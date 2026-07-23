
import type { Company, LeadPayload, ServicePrice } from "../../types.js";
import { runRefriZapAgent } from "../../services/openai.js";
import type { LeadState, ServiceType } from "../state/LeadState.js";
import type { AgentResult } from "./AgentResult.js";

export interface AIEngineInput {
  leadState: LeadState;
  company: Company;
  servicePrices: ServicePrice[];
  customerMessage: string;
  history: {
    direction: string;
    content: string | null;
  }[];
  mediaUrl?: string;
}

export class AIEngine {
  private isPlaceholder(value: string): boolean {
    const normalized = value.trim().toLowerCase();
    return (
      normalized === "" ||
      normalized.includes("nao coletado") ||
      normalized.includes("nao informado") ||
      normalized.includes("indefinido")
    );
  }

  private mergeString(currentValue: string | undefined, nextValue: string | undefined): string | undefined {
    if (!nextValue || this.isPlaceholder(nextValue)) {
      return currentValue;
    }

    return nextValue.trim();
  }

  private parseBtus(capacidadeBtu?: string): number | undefined {
    if (!capacidadeBtu) return undefined;
    const digitsOnly = capacidadeBtu.replace(/\D/g, "");
    if (!digitsOnly) return undefined;

    const parsed = Number(digitsOnly);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  private mapServiceType(lead?: LeadPayload): ServiceType {
    const source = `${lead?.tipo_servico ?? ""} ${lead?.categoria_lead ?? ""}`.toLowerCase();

    if (source.includes("instal")) return "installation";
    if (source.includes("manut") || source.includes("reparo")) return "maintenance";
    if (source.includes("limpeza") || source.includes("higien")) return "cleaning";
    if (source.includes("pmoc")) return "pmoc";
    if (source.includes("orcamento") || source.includes("budget")) return "budget";

    return "unknown";
  }

  private parseAccessNeed(value?: string): { ladder?: boolean; scaffold?: boolean } {
    if (!value) return {};

    const normalized = value.toLowerCase();
    const denied = normalized.includes("nao") && (
      normalized.includes("escada") ||
      normalized.includes("andaime") ||
      normalized.includes("plataforma")
    );

    if (denied) {
      return { ladder: false, scaffold: false };
    }

    return {
      ladder: normalized.includes("escada") ? true : undefined,
      scaffold: normalized.includes("andaime") || normalized.includes("plataforma") ? true : undefined
    };
  }

  private appendUnique(values: string[], nextValue?: string): string[] {
    if (!nextValue) return values;
    return values.includes(nextValue) ? values : [...values, nextValue];
  }

  private updateLeadState(
    leadState: LeadState,
    result: {
      text?: string;
      lead?: LeadPayload;
    },
    context: {
      mediaUrl?: string;
    }
  ): LeadState {
    const { lead } = result;

    const updatedLeadState: LeadState = {
      ...leadState,
      service: lead ? this.mapServiceType(lead) : leadState.service,
      customer: {
        ...leadState.customer,
        name: this.mergeString(leadState.customer.name, lead?.cliente_nome)
      },
      equipment: {
        ...leadState.equipment,
        model: this.mergeString(leadState.equipment.model, lead?.equipamento_modelo),
        btus: this.parseBtus(lead?.capacidade_btu) ?? leadState.equipment.btus
      },
      location: {
        ...leadState.location,
        wallMaterial: this.mergeString(leadState.location.wallMaterial, lead?.local_aparelho)
      },
      infrastructure: {
        ...leadState.infrastructure,
        ...this.parseAccessNeed(lead?.necessidade_escada_andaime)
      },
      attachments: {
        photos: this.appendUnique(leadState.attachments.photos, context.mediaUrl),
        videos: leadState.attachments.videos,
        documents: this.appendUnique(
          leadState.attachments.documents,
          lead?.url_documento_midia
        )
      },
      completed: lead ? true : leadState.completed
    };

    return updatedLeadState;
  }

  async process(input: AIEngineInput): Promise<AgentResult> {
    const result = await runRefriZapAgent({
      leadState: input.leadState,
      company: input.company,
      servicePrices: input.servicePrices,
      customerMessage: input.customerMessage,
      history: input.history,
      mediaUrl: input.mediaUrl,
    });

    const updatedLeadState = this.updateLeadState(
      input.leadState,
      result,
      {
        mediaUrl: input.mediaUrl
      }
    );

    return {
      text: result.text,
      lead: result.lead,
      leadState: updatedLeadState,
      completed: !!result.lead,
    };
  }
}