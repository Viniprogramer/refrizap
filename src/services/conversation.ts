import { createLeadState } from "../ai/state/LeadState.js";
import {
  getLeadState,
  saveLeadState,
  deleteLeadState
} from "../repositories/LeadStateRepository.js";

import { randomUUID } from "crypto";
import {
  getCompanyById,
  getCompanyServicePrices,
  getConversationStatus,
  getRecentMessages,
  saveLead,
  saveMessage,
  setConversationStatus
} from "../db.js";
import type { LeadPayload, NormalizedIncomingMessage } from "../types.js";
import { dispatchLead } from "./destination.js";
import { transcribeAudioFromUrl } from "./openai.js";
import { AIEngine } from "../ai/engine/AIEngine.js";
import { uploadMediaAndGetPublicUrl } from "./storage.js";
import { enrichLeadWithTriageQuality } from "./triageQuality.js";
import { sendTextMessage } from "./whatsapp.js";

function hasUrgentHandoffByText(text: string): boolean {
  const normalized = text.toLowerCase();
  return (
    normalized.includes("atendente") ||
    normalized.includes("humano") ||
    normalized.includes("reclam")
  );
}

function buildFallbackLead(params: {
  input: NormalizedIncomingMessage;
  mediaUrl?: string;
  text: string;
  reason: string;
}): LeadPayload {
  return {
    cliente_nome: params.input.senderName,
    categoria_lead: `[${params.reason}]`,
    tipo_servico: "TRIAGEM MANUAL",
    orcamento_faixa: "Nao coletado",
    prazo_execucao: "Nao coletado",
    decisor_compra: "Nao coletado",
    equipamento_modelo: "Nao coletado",
    capacidade_btu: "Nao coletado",
    sintoma_principal: "Nao coletado",
    local_problema: "Nao coletado",
    impacto_urgencia: "Nao coletado",
    diagnostico_provavel: "Nao coletado",
    confianca_diagnostico: "baixa",
    proximo_passo_recomendado: "Avaliacao tecnica humana",
    necessita_handoff_humano: true,
    ambiente_trabalho: "Nao coletado",
    local_aparelho: "Nao coletado",
    necessidade_escada_andaime: "Nao coletado",
    foto_local_status: params.mediaUrl ? "Midia recebida" : "Sem foto do local",
    detalhes_dimensionamento: "Nao coletado automaticamente.",
    compatibilidade_gas: "Indefinido",
    logistica_altura: "Nao informado",
    url_documento_midia: params.mediaUrl,
    resumo_engenharia: `Handoff imediato acionado por regra: ${params.reason}. Conteudo recebido: ${params.text.slice(
      0,
      500
    )}`
  };
}

async function finalizeHandoff(params: {
  input: NormalizedIncomingMessage;
  lead: LeadPayload;
  forceHumanMode?: boolean;
}): Promise<void> {
  const company = await getCompanyById(params.input.companyId);
  if (!company) throw new Error(`Empresa ${params.input.companyId} nao encontrada`);

  const lead = enrichLeadWithTriageQuality(params.lead);

  await saveLead({
    companyId: params.input.companyId,
    whatsappNumber: params.input.from,
    payload: lead
  });

  await dispatchLead({
    company,
    lead,
    customerWhatsapp: params.input.from
  });

  const shouldHandoffToHuman = params.forceHumanMode ?? lead.necessita_handoff_humano !== false;

  if (shouldHandoffToHuman) {
    await setConversationStatus(params.input.companyId, params.input.from, "human_mode");
  }

  const closing = shouldHandoffToHuman
    ? "Perfeito. Triagem concluida e seu relatorio tecnico foi enviado. Um engenheiro humano assumira o chat em instantes."
    : "Perfeito. Triagem concluida com diagnostico preliminar e relatorio tecnico enviado para a equipe. Se quiser, sigo te ajudando por aqui.";

  await sendTextMessage(params.input.from, closing);
  await saveMessage({
    companyId: params.input.companyId,
    whatsappNumber: params.input.from,
    direction: "outbound",
    content: closing
  });
}

export async function processIncomingMessage(input: NormalizedIncomingMessage, rawPayload: unknown): Promise<void> {
  const status = await getConversationStatus(input.companyId, input.from);
  let leadState = await getLeadState(
  input.companyId,
  input.from
);

if (!leadState) {
  leadState = createLeadState(
    input.companyId,
    input.from
  );

  await saveLeadState(
    input.companyId,
    input.from,
    leadState
  );
}
  if (status === "human_mode") {
    return;
  }

  await saveMessage({
    companyId: input.companyId,
    whatsappNumber: input.from,
    direction: "inbound",
    content: input.text,
    rawPayload
  });

  let publicMediaUrl: string | undefined;
  if (input.mediaUrl) {
    publicMediaUrl = await uploadMediaAndGetPublicUrl({
      mediaUrl: input.mediaUrl,
      fileName: `${input.companyId}/${input.from}/${Date.now()}-${randomUUID()}`,
      contentType: input.mimeType
    });
  }

  let text = input.text ?? "";

  if (input.type === "audio" && input.mediaUrl) {
    const transcript = await transcribeAudioFromUrl(input.mediaUrl, input.mimeType);
    text = transcript;
    await saveMessage({
      companyId: input.companyId,
      whatsappNumber: input.from,
      direction: "inbound",
      content: `[TRANSCRICAO_AUDIO] ${transcript}`
    });
  }

  if (!text.trim()) {
    text = "Cliente enviou uma midia sem texto";
  }

  if (input.type === "document" && (input.mimeType ?? "").toLowerCase().includes("pdf")) {
    const lead = buildFallbackLead({
      input,
      mediaUrl: publicMediaUrl,
      text,
      reason: "HANDOFF DOCUMENTO"
    });
    await finalizeHandoff({ input, lead, forceHumanMode: true });
    return;
  }

  if (hasUrgentHandoffByText(text)) {
    const lead = buildFallbackLead({
      input,
      mediaUrl: publicMediaUrl,
      text,
      reason: "HANDOFF HUMANO"
    });
    await finalizeHandoff({ input, lead, forceHumanMode: true });
    return;
  }

  const company = await getCompanyById(input.companyId);
  if (!company) {
    throw new Error(`Empresa ${input.companyId} nao encontrada`);
  }

  const history = await getRecentMessages({
    companyId: input.companyId,
    whatsappNumber: input.from,
    limit: 12
  });

  const servicePrices = await getCompanyServicePrices(input.companyId);

 const engine = new AIEngine();
const aiResult = await engine.process({
  leadState,
  company,
  servicePrices,
  customerMessage: text,
  history,
  mediaUrl: publicMediaUrl
});

await saveLeadState(
  input.companyId,
  input.from,
  aiResult.leadState
);

  if (aiResult.lead) {
    if (!aiResult.lead.url_documento_midia && publicMediaUrl) {
      aiResult.lead.url_documento_midia = publicMediaUrl;
    }

    await finalizeHandoff({ input, lead: aiResult.lead });
    return;
  }

  const answer =
    aiResult.text ??
    "Fechado. Me confirma por favor o tipo do imovel para eu concluir sua pre-vistoria?";

  await sendTextMessage(input.from, answer);
  await saveMessage({
    companyId: input.companyId,
    whatsappNumber: input.from,
    direction: "outbound",
    content: answer
  });
}
