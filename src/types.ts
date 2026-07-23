export type ConversationStatus = "bot_active" | "human_mode";

export type DestinationType = "google_sheets" | "whatsapp_owner";

export interface Company {
  id: number;
  name: string;
  city: string;
  follow_up_enabled: boolean;
  destination_type: DestinationType;
  destination_webhook_url: string | null;
  owner_whatsapp: string | null;
}

export interface FollowUpTemplate {
  step_number: number;
  inactivity_minutes: number;
  template_text: string;
  is_active: boolean;
}

export interface ServicePrice {
  service_code: string;
  service_name: string;
  price_cents: number;
  currency: string;
  is_active: boolean;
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
  orcamento_faixa?: string;
  prazo_execucao?: string;
  decisor_compra?: string;
  equipamento_modelo?: string;
  capacidade_btu?: string;
  sintoma_principal?: string;
  local_problema?: string;
  impacto_urgencia?: string;
  diagnostico_provavel?: string;
  confianca_diagnostico?: "baixa" | "media" | "alta";
  proximo_passo_recomendado?: string;
  necessita_handoff_humano?: boolean;
  ambiente_trabalho?: string;
  local_aparelho?: string;
  necessidade_escada_andaime?: string;
  foto_local_status?: string;
  tipo_fluxo?: "manutencao_reparo" | "pmoc_empresas" | "instalacao_vistoria" | "outros";
  lead_score?: "quente" | "morno" | "frio";
  triagem_status?: "completa" | "incompleta";
  pendencias_triagem?: string[];
  detalhes_dimensionamento?: string;
  compatibilidade_gas?: string;
  logistica_altura?: string;
  url_documento_midia?: string;
  resumo_engenharia: string;
}
