import type { LeadPayload } from "../../types.js";
import type { LeadState } from "../state/LeadState.js";

export interface AgentResult {
  text?: string;
  lead?: LeadPayload;
  leadState: LeadState;
  completed: boolean;
}