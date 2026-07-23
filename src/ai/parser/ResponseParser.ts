import OpenAI from "openai";
import type { LeadPayload } from "../../types.js";

export interface ParsedAIResponse {
  text?: string;
  lead?: LeadPayload;
}

export class ResponseParser {
  static parse(
    message: OpenAI.Chat.Completions.ChatCompletionMessage
  ): ParsedAIResponse {
    const functionCall = message.tool_calls?.find(
      (
        call
      ): call is OpenAI.Chat.Completions.ChatCompletionMessageFunctionToolCall =>
        call.type === "function" &&
        call.function.name === "criar_lead_planilha"
    );

    if (functionCall?.function.arguments) {
      return {
        lead: JSON.parse(functionCall.function.arguments) as LeadPayload
      };
    }

    return {
      text:
        message.content ??
        "Perfeito. Pode me passar mais um detalhe para eu concluir sua triagem?"
    };
  }
}