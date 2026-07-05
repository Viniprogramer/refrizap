import axios from "axios";
import type { Company, LeadPayload } from "../types.js";
import { sendTextMessage } from "./whatsapp.js";

function formatOwnerNotification(lead: LeadPayload, customerWhatsapp: string): string {
  const lines = [
    "*Novo Lead RefriZap*",
    `WhatsApp: ${customerWhatsapp}`,
    `Categoria: ${lead.categoria_lead}`,
    `Servico: ${lead.tipo_servico}`,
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

    await axios.post(params.company.destination_webhook_url, {
      data_hora: new Date().toISOString(),
      whatsapp: params.customerWhatsapp,
      categoria: params.lead.categoria_lead,
      servico: params.lead.tipo_servico,
      metragem_sistema: params.lead.detalhes_dimensionamento ?? "",
      gas: params.lead.compatibilidade_gas ?? "",
      altura_andaime: params.lead.logistica_altura ?? "",
      link_midia: params.lead.url_documento_midia ?? "",
      resumo_ia: params.lead.resumo_engenharia
    });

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
