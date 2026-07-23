import axios from "axios";
import { config } from "../config.js";
import type { Company, LeadPayload } from "../types.js";
import { executeWithIntegrationTelemetry } from "./integrationTelemetry.js";
import { withRetry } from "../utils/resilience.js";
import { sendTextMessage } from "./whatsapp.js";

function formatOwnerNotification(lead: LeadPayload, customerWhatsapp: string): string {
  const lines = [
    "*Novo Lead RefriZap*",
    `WhatsApp: ${customerWhatsapp}`,
    `Categoria: ${lead.categoria_lead}`,
    `Servico: ${lead.tipo_servico}`,
    `Fluxo: ${lead.tipo_fluxo ?? "Nao classificado"}`,
    `Score: ${lead.lead_score ?? "Nao classificado"}`,
    `Status Triagem: ${lead.triagem_status ?? "Nao classificado"}`,
    `Modelo/Tipo Equipamento: ${lead.equipamento_modelo ?? "Nao informado"}`,
    `Capacidade (BTU): ${lead.capacidade_btu ?? "Nao informado"}`,
    `Sintoma Principal: ${lead.sintoma_principal ?? "Nao informado"}`,
    `Local do Problema: ${lead.local_problema ?? "Nao informado"}`,
    `Impacto/Urgencia: ${lead.impacto_urgencia ?? "Nao informado"}`,
    `Diagnostico Provavel: ${lead.diagnostico_provavel ?? "Nao informado"}`,
    `Confianca Diagnostico: ${lead.confianca_diagnostico ?? "Nao informado"}`,
    `Proximo Passo: ${lead.proximo_passo_recomendado ?? "Nao informado"}`,
    `Handoff Humano: ${lead.necessita_handoff_humano === false ? "Nao" : "Sim"}`,
    `Ambiente de Trabalho: ${lead.ambiente_trabalho ?? "Nao informado"}`,
    `Local do Aparelho: ${lead.local_aparelho ?? "Nao informado"}`,
    `Escada/Andaime: ${lead.necessidade_escada_andaime ?? "Nao informado"}`,
    `Foto do Local: ${lead.foto_local_status ?? "Nao informado"}`,
    `Orcamento: ${lead.orcamento_faixa ?? "Nao informado"}`,
    `Prazo: ${lead.prazo_execucao ?? "Nao informado"}`,
    `Decisor: ${lead.decisor_compra ?? "Nao informado"}`,
    `Dimensionamento: ${lead.detalhes_dimensionamento ?? "Nao informado"}`,
    `Gas: ${lead.compatibilidade_gas ?? "Indefinido"}`,
    `Altura/Andaime: ${lead.logistica_altura ?? "Nao informado"}`,
    `Midia: ${lead.url_documento_midia ?? "Sem anexo"}`,
    `Resumo IA: ${lead.resumo_engenharia}`
  ];

  return lines.join("\n");
}

export async function dispatchLead(params: {
  company: Company;
  lead: LeadPayload;
  customerWhatsapp: string;
}): Promise<void> {
  if (params.company.destination_type === "google_sheets") {
    if (!params.company.destination_webhook_url) {
      throw new Error("destination_webhook_url nao configurado para Google Sheets");
    }

    const destinationWebhookUrl = params.company.destination_webhook_url;

    await executeWithIntegrationTelemetry("destination_webhook", () =>
      withRetry(
        async () =>
          axios.post(
            destinationWebhookUrl,
            {
              data_hora: new Date().toISOString(),
              whatsapp: params.customerWhatsapp,
              categoria: params.lead.categoria_lead,
              servico: params.lead.tipo_servico,
              fluxo_triagem: params.lead.tipo_fluxo ?? "",
              score_lead: params.lead.lead_score ?? "",
              status_triagem: params.lead.triagem_status ?? "",
              equipamento_modelo: params.lead.equipamento_modelo ?? "",
              capacidade_btu: params.lead.capacidade_btu ?? "",
              sintoma_principal: params.lead.sintoma_principal ?? "",
              local_problema: params.lead.local_problema ?? "",
              impacto_urgencia: params.lead.impacto_urgencia ?? "",
              diagnostico_provavel: params.lead.diagnostico_provavel ?? "",
              confianca_diagnostico: params.lead.confianca_diagnostico ?? "",
              proximo_passo_recomendado: params.lead.proximo_passo_recomendado ?? "",
              necessita_handoff_humano: params.lead.necessita_handoff_humano === false ? "nao" : "sim",
              ambiente_trabalho: params.lead.ambiente_trabalho ?? "",
              local_aparelho: params.lead.local_aparelho ?? "",
              necessidade_escada_andaime: params.lead.necessidade_escada_andaime ?? "",
              foto_local_status: params.lead.foto_local_status ?? "",
              orcamento_faixa: params.lead.orcamento_faixa ?? "",
              prazo_execucao: params.lead.prazo_execucao ?? "",
              decisor_compra: params.lead.decisor_compra ?? "",
              metragem_sistema: params.lead.detalhes_dimensionamento ?? "",
              gas: params.lead.compatibilidade_gas ?? "",
              altura_andaime: params.lead.logistica_altura ?? "",
              link_midia: params.lead.url_documento_midia ?? "",
              resumo_ia: params.lead.resumo_engenharia
            },
            {
              timeout: config.HTTP_TIMEOUT_MS
            }
          ),
        {
          maxRetries: config.INTEGRATION_MAX_RETRIES,
          baseDelayMs: config.INTEGRATION_RETRY_BASE_MS
        }
      )
    );

    return;
  }

  if (params.company.destination_type === "whatsapp_owner") {
    if (!params.company.owner_whatsapp) {
      throw new Error("owner_whatsapp nao configurado para destino via WhatsApp");
    }

    const text = formatOwnerNotification(params.lead, params.customerWhatsapp);
    await sendTextMessage(params.company.owner_whatsapp, text);
    return;
  }

  throw new Error(`Destino desconhecido: ${params.company.destination_type}`);
}
