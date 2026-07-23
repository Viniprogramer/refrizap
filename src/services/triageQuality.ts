import type { LeadPayload } from "../types.js";

const UNKNOWN_VALUES = new Set(["", "nao informado", "não informado", "nao coletado", "n/a", "na"]);

function normalize(value: string | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function hasKnownValue(value: string | undefined): boolean {
  const normalized = normalize(value);
  if (!normalized) return false;
  return !UNKNOWN_VALUES.has(normalized);
}

function inferFlowType(lead: LeadPayload): LeadPayload["tipo_fluxo"] {
  const base = `${lead.categoria_lead} ${lead.tipo_servico} ${lead.resumo_engenharia}`.toLowerCase();

  if (base.includes("pmoc") || base.includes("contrato")) {
    return "pmoc_empresas";
  }

  if (
    base.includes("instal") ||
    base.includes("vistoria") ||
    base.includes("infraestrutura") ||
    base.includes("vrf") ||
    base.includes("dutado")
  ) {
    return "instalacao_vistoria";
  }

  if (
    base.includes("manuten") ||
    base.includes("reparo") ||
    base.includes("nao gela") ||
    base.includes("pingando") ||
    base.includes("erro")
  ) {
    return "manutencao_reparo";
  }

  return "outros";
}

function buildTechnicalPending(lead: LeadPayload, flowType: LeadPayload["tipo_fluxo"]): string[] {
  const pending: string[] = [];

  if (!hasKnownValue(lead.resumo_engenharia)) {
    pending.push("Resumo tecnico da solicitacao");
  }

  if (!hasKnownValue(lead.equipamento_modelo)) {
    pending.push("Modelo/tipo do equipamento");
  }

  if (!hasKnownValue(lead.capacidade_btu)) {
    pending.push("Capacidade aproximada (BTU)");
  }

  if (!hasKnownValue(lead.ambiente_trabalho)) {
    pending.push("Descricao do ambiente de trabalho");
  }

  if (!hasKnownValue(lead.local_aparelho)) {
    pending.push("Local exato do aparelho/servico");
  }

  if (!hasKnownValue(lead.necessidade_escada_andaime)) {
    pending.push("Necessidade de escada/andaime/acesso especial");
  }

  if (!hasKnownValue(lead.foto_local_status)) {
    pending.push("Status da foto/video do local");
  }

  if (flowType === "instalacao_vistoria") {
    if (!hasKnownValue(lead.detalhes_dimensionamento)) {
      pending.push("Dimensionamento/medidas aproximadas do ambiente");
    }
    if (!hasKnownValue(lead.logistica_altura)) {
      pending.push("Logistica de altura/acesso da unidade externa");
    }
  }

  if (flowType === "manutencao_reparo") {
    if (!hasKnownValue(lead.sintoma_principal)) {
      pending.push("Sintoma principal do defeito");
    }
    if (!hasKnownValue(lead.local_problema)) {
      pending.push("Local onde o problema ocorre (interno/externo)");
    }
    if (!hasKnownValue(lead.impacto_urgencia)) {
      pending.push("Impacto/urgencia operacional do problema");
    }
    if (!hasKnownValue(lead.diagnostico_provavel)) {
      pending.push("Diagnostico preliminar provavel");
    }
    if (!hasKnownValue(lead.proximo_passo_recomendado)) {
      pending.push("Proximo passo recomendado");
    }
  }

  if (flowType === "pmoc_empresas") {
    if (!hasKnownValue(lead.detalhes_dimensionamento)) {
      pending.push("Quantidade aproximada de equipamentos/escopo PMOC");
    }
  }

  return pending;
}

function buildCommercialPending(lead: LeadPayload): string[] {
  const pending: string[] = [];

  if (!hasKnownValue(lead.orcamento_faixa)) {
    pending.push("Faixa de orcamento");
  }
  if (!hasKnownValue(lead.prazo_execucao)) {
    pending.push("Prazo para executar/fechar");
  }
  if (!hasKnownValue(lead.decisor_compra)) {
    pending.push("Identificacao do decisor de compra");
  }

  return pending;
}

function computeScore(params: {
  commercialCollected: number;
  technicalPending: number;
  hasMedia: boolean;
  hasEngineeringSummary: boolean;
}): LeadPayload["lead_score"] {
  let points = 0;
  points += params.commercialCollected * 2;
  points += params.hasEngineeringSummary ? 2 : 0;
  points += params.hasMedia ? 1 : 0;
  points -= params.technicalPending;

  if (points >= 7) return "quente";
  if (points >= 4) return "morno";
  return "frio";
}

export function enrichLeadWithTriageQuality(lead: LeadPayload): LeadPayload {
  const flowType = inferFlowType(lead);
  const normalized: LeadPayload = {
    ...lead,
    orcamento_faixa: hasKnownValue(lead.orcamento_faixa) ? lead.orcamento_faixa : "Nao informado",
    prazo_execucao: hasKnownValue(lead.prazo_execucao) ? lead.prazo_execucao : "Nao informado",
    decisor_compra: hasKnownValue(lead.decisor_compra) ? lead.decisor_compra : "Nao informado",
    equipamento_modelo: hasKnownValue(lead.equipamento_modelo) ? lead.equipamento_modelo : "Nao informado",
    capacidade_btu: hasKnownValue(lead.capacidade_btu) ? lead.capacidade_btu : "Nao informado",
    sintoma_principal: hasKnownValue(lead.sintoma_principal) ? lead.sintoma_principal : "Nao informado",
    local_problema: hasKnownValue(lead.local_problema) ? lead.local_problema : "Nao informado",
    impacto_urgencia: hasKnownValue(lead.impacto_urgencia) ? lead.impacto_urgencia : "Nao informado",
    diagnostico_provavel: hasKnownValue(lead.diagnostico_provavel) ? lead.diagnostico_provavel : "Nao informado",
    confianca_diagnostico: lead.confianca_diagnostico ?? "baixa",
    proximo_passo_recomendado: hasKnownValue(lead.proximo_passo_recomendado)
      ? lead.proximo_passo_recomendado
      : "Avaliacao tecnica humana",
    necessita_handoff_humano: lead.necessita_handoff_humano ?? true,
    ambiente_trabalho: hasKnownValue(lead.ambiente_trabalho) ? lead.ambiente_trabalho : "Nao informado",
    local_aparelho: hasKnownValue(lead.local_aparelho) ? lead.local_aparelho : "Nao informado",
    necessidade_escada_andaime: hasKnownValue(lead.necessidade_escada_andaime)
      ? lead.necessidade_escada_andaime
      : "Nao informado",
    foto_local_status: hasKnownValue(lead.foto_local_status) ? lead.foto_local_status : "Sem foto confirmada",
    tipo_fluxo: flowType
  };

  const technicalPending = buildTechnicalPending(normalized, flowType);
  const commercialPending = buildCommercialPending(normalized);
  const pending = [...technicalPending, ...commercialPending];

  const commercialCollected = [normalized.orcamento_faixa, normalized.prazo_execucao, normalized.decisor_compra].filter(
    (value) => hasKnownValue(value)
  ).length;

  const score = computeScore({
    commercialCollected,
    technicalPending: technicalPending.length,
    hasMedia: hasKnownValue(normalized.url_documento_midia),
    hasEngineeringSummary: hasKnownValue(normalized.resumo_engenharia)
  });

  const triageStatus: LeadPayload["triagem_status"] = pending.length <= 1 ? "completa" : "incompleta";

  const notes =
    pending.length > 0
      ? ` Pendencias da triagem: ${pending.map((item) => `[${item}]`).join(" ")}.`
      : "";

  return {
    ...normalized,
    lead_score: score,
    triagem_status: triageStatus,
    pendencias_triagem: pending,
    resumo_engenharia: `${normalized.resumo_engenharia}${notes}`.slice(0, 4000)
  };
}
