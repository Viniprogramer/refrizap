
import type { Company, LeadPayload, ServicePrice } from "../../types.js";
import { runRefriZapAgent } from "../../services/openai.js";
import type { LeadState } from "../state/LeadState.js";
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
  private updateLeadState(
    leadState: LeadState,
    result: {
      text?: string;
      lead?: LeadPayload;
    }
  ): LeadState {
    // Nas próximas etapas vamos atualizar os campos do LeadState aqui.
    return leadState;
  }

  async process(input: AIEngineInput): Promise<AgentResult> {
    const result = await runRefriZapAgent({
      company: input.company,
      servicePrices: input.servicePrices,
      customerMessage: input.customerMessage,
      history: input.history,
      mediaUrl: input.mediaUrl,
    });

    const updatedLeadState = this.updateLeadState(
      input.leadState,
      result
    );

    return {
      text: result.text,
      lead: result.lead,
      leadState: updatedLeadState,
      completed: !!result.lead,
    };
  }
}