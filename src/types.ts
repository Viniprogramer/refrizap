export type ConversationStatus = "bot_active" | "human_mode";

export type DestinationType = "google_sheets" | "whatsapp_owner";

export interface Company {
  id: number;
  name: string;
  city: string;
  destination_type: DestinationType;
  destination_webhook_url: string | null;
  owner_whatsapp: string | null;
}

export interface NormalizedIncomingMessage {
  messageId: string;
  companyId: number;
  from: string;
  senderName?: string;
  type: "text" | "audio" | "image" | "document";
  text?: string;
  mediaUrl?: string;
  mimeType?: string;
}

export interface LeadPayload {
  cliente_nome?: string;
  categoria_lead: string;
  tipo_servico: string;
  detalhes_dimensionamento?: string;
  compatibilidade_gas?: string;
  logistica_altura?: string;
  url_documento_midia?: string;
  resumo_engenharia: string;
}
