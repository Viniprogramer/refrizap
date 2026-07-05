import { randomUUID } from "crypto";
import { getCompanyById, getConversationStatus, getRecentMessages, saveLead, saveMessage, setConversationStatus, tryRegisterMessageId } from "../db.js";
import { dispatchLead } from "./destination.js";
import { runRefriZapAgent, transcribeAudioFromUrl } from "./openai.js";
import { uploadMediaAndGetPublicUrl } from "./storage.js";
import { sendTextMessage } from "./whatsapp.js";
function hasUrgentHandoffByText(text) {
    const normalized = text.toLowerCase();
    return (normalized.includes("atendente") ||
        normalized.includes("humano") ||
        normalized.includes("reclam"));
}
function buildFallbackLead(params) {
    return {
        cliente_nome: params.input.senderName,
        categoria_lead: `[${params.reason}]`,
        tipo_servico: "TRIAGEM MANUAL",
        detalhes_dimensionamento: "Nao coletado automaticamente.",
        compatibilidade_gas: "Indefinido",
        logistica_altura: "Nao informado",
        url_documento_midia: params.mediaUrl,
        resumo_engenharia: `Handoff imediato acionado por regra: ${params.reason}. Conteudo recebido: ${params.text.slice(0, 500)}`
    };
}
async function finalizeHandoff(params) {
    const company = await getCompanyById(params.input.companyId);
    if (!company)
        throw new Error(`Empresa ${params.input.companyId} nao encontrada`);
    await saveLead({
        companyId: params.input.companyId,
        whatsappNumber: params.input.from,
        payload: params.lead
    });
    await dispatchLead({
        company,
        lead: params.lead,
        customerWhatsapp: params.input.from
    });
    await setConversationStatus(params.input.companyId, params.input.from, "human_mode");
    const closing = "Perfeito. Triagem concluida e seu relatorio tecnico foi enviado. Um engenheiro humano assumira o chat em instantes.";
    await sendTextMessage(params.input.from, closing);
    await saveMessage({
        companyId: params.input.companyId,
        whatsappNumber: params.input.from,
        direction: "outbound",
        content: closing
    });
}
export async function processIncomingMessage(input, rawPayload) {
    const isNewMessage = await tryRegisterMessageId(input.companyId, input.messageId);
    if (!isNewMessage) {
        return;
    }
    const status = await getConversationStatus(input.companyId, input.from);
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
    let publicMediaUrl;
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
        await finalizeHandoff({ input, lead });
        return;
    }
    if (hasUrgentHandoffByText(text)) {
        const lead = buildFallbackLead({
            input,
            mediaUrl: publicMediaUrl,
            text,
            reason: "HANDOFF HUMANO"
        });
        await finalizeHandoff({ input, lead });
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
    const aiResult = await runRefriZapAgent({
        company,
        customerMessage: text,
        history,
        mediaUrl: publicMediaUrl
    });
    if (aiResult.lead) {
        if (!aiResult.lead.url_documento_midia && publicMediaUrl) {
            aiResult.lead.url_documento_midia = publicMediaUrl;
        }
        await finalizeHandoff({ input, lead: aiResult.lead });
        return;
    }
    const answer = aiResult.text ??
        "Fechado. Me confirma por favor o tipo do imovel para eu concluir sua pre-vistoria?";
    await sendTextMessage(input.from, answer);
    await saveMessage({
        companyId: input.companyId,
        whatsappNumber: input.from,
        direction: "outbound",
        content: answer
    });
}
