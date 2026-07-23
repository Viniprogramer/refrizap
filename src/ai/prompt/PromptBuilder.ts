import type { Company, ServicePrice } from "../../types.js";
import { REFRIZAP_SYSTEM_PROMPT } from "../../prompts/systemPrompt.js";
import type { LeadState } from "../state/LeadState.js";

function formatBrlFromCents(priceCents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL"
  }).format(priceCents / 100);
}

function buildFixedPricesSection(servicePrices: ServicePrice[]): string {
  const active = servicePrices.filter(
    (item) =>
      item.is_active &&
      item.currency.toUpperCase() === "BRL"
  );

  if (active.length === 0) {
    return [
      "- Limpeza de Split Hi-Wall ate 12.000 BTUs: R$ 200,00.",
      "- Limpeza de Split Hi-Wall de 18.000 a 24.000 BTUs: R$ 250,00."
    ].join("\n");
  }

  return active
    .map(
      (item) =>
        `- ${item.service_name}: ${formatBrlFromCents(item.price_cents)}.`
    )
    .join("\n");
}

export class PromptBuilder {
  private static buildLeadMemorySection(leadState?: LeadState): string {
    if (!leadState) {
      return [
        "=== MEMORIA DO LEAD (ESTADO ATUAL) ===",
        "Sem memoria previa registrada para este cliente.",
        "Use apenas os dados confirmados na conversa atual."
      ].join("\n");
    }

    return [
      "=== MEMORIA DO LEAD (ESTADO ATUAL) ===",
      "Use este estado como memoria da conversa. Nao repita perguntas de campos ja preenchidos.",
      "Quando houver dados novos mais especificos, atualize o contexto.",
      JSON.stringify(leadState)
    ].join("\n");
  }

  static build(
    company: Company,
    servicePrices: ServicePrice[],
    leadState?: LeadState
  ): string {
    const basePrompt = REFRIZAP_SYSTEM_PROMPT
      .replace("{{nome_da_empresa}}", company.name)
      .replace("{{cidade_da_empresa}}", company.city)
      .replace(
        "{{valores_fixos_empresa}}",
        buildFixedPricesSection(servicePrices)
      );

    return `${basePrompt}\n\n${this.buildLeadMemorySection(leadState)}`;
  }
}