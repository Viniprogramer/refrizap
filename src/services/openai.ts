import { createChatCompletion } from "../ai/client/OpenAIClient.js";
import { PromptBuilder } from "../ai/prompt/PromptBuilder.js";
import { ResponseParser } from "../ai/parser/ResponseParser.js";

import OpenAI from "openai";
import { toFile } from "openai/uploads";
import { randomUUID } from "crypto";
import { config } from "../config.js";
import { REFRIZAP_SYSTEM_PROMPT } from "../prompts/systemPrompt.js";
import type { Company, LeadPayload, ServicePrice } from "../types.js";
import { downloadMedia } from "./storage.js";
import { executeWithIntegrationTelemetry } from "./integrationTelemetry.js";
import { withRetry } from "../utils/resilience.js";

const openai = new OpenAI({ apiKey: config.OPENAI_API_KEY });

const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "criar_lead_planilha",
      description: "Executada automaticamente quando a IA finaliza a triagem ou identifica um caso de Handoff/Humano.",
      parameters: {
        type: "object",
        properties: {
          cliente_nome: { type: "string" },
          categoria_lead: { type: "string" },
          tipo_servico: { type: "string" },
          orcamento_faixa: { type: "string" },
          prazo_execucao: { type: "string" },
          decisor_compra: { type: "string" },
          equipamento_modelo: { type: "string" },
          capacidade_btu: { type: "string" },
          sintoma_principal: { type: "string" },
          local_problema: { type: "string" },
          impacto_urgencia: { type: "string" },
          diagnostico_provavel: { type: "string" },
          confianca_diagnostico: { type: "string", enum: ["baixa", "media", "alta"] },
          proximo_passo_recomendado: { type: "string" },
          necessita_handoff_humano: { type: "boolean" },
          ambiente_trabalho: { type: "string" },
          local_aparelho: { type: "string" },
          necessidade_escada_andaime: { type: "string" },
          foto_local_status: { type: "string" },
          detalhes_dimensionamento: { type: "string" },
          compatibilidade_gas: { type: "string" },
          logistica_altura: { type: "string" },
          url_documento_midia: { type: "string" },
          resumo_engenharia: { type: "string" }
        },
        required: ["categoria_lead", "tipo_servico", "resumo_engenharia"]

        
      }
      
    }
  }
  
];

export interface ExtractedData {
  customer?: {
    name?: string;
  };

  service?: string;

  equipment?: {
    model?: string;
    btus?: number;
  };
}

export interface OpenAIAgentResult {
  text?: string;
  lead?: LeadPayload;
  extractedData?: ExtractedData;
}

export async function transcribeAudioFromUrl(url: string, mimeType = "audio/ogg"): Promise<string> {
  const buffer = await downloadMedia(url);
  const file = await toFile(buffer, `audio-${randomUUID()}.ogg`, { type: mimeType });

  const transcript = await executeWithIntegrationTelemetry("openai_whisper", () =>
    withRetry(
      async () =>
        openai.audio.transcriptions.create({
          model: "whisper-1",
          file
        }),
      {
        maxRetries: config.INTEGRATION_MAX_RETRIES,
        baseDelayMs: config.INTEGRATION_RETRY_BASE_MS
      }
    )
  );

  return transcript.text;
}

export async function runRefriZapAgent(params: {
  company: Company;
  servicePrices: ServicePrice[];
  customerMessage: string;
  history: Array<{ direction: string; content: string | null }>;
  mediaUrl?: string;
}): Promise<Promise<OpenAIAgentResult> > {
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
  {
    role: "system",
    content: PromptBuilder.build(
      params.company,
      params.servicePrices
    )
  }
];

  for (const item of params.history) {
    if (!item.content) continue;
    messages.push({
      role: item.direction === "inbound" ? "user" : "assistant",
      content: item.content
    });
  }

  let userContent = params.customerMessage;
  if (params.mediaUrl) {
    userContent = `${userContent}\n\n[MIDIA_RECEBIDA]: ${params.mediaUrl}`;
  }

  messages.push({ role: "user", content: userContent });

  const completion = await executeWithIntegrationTelemetry("openai_chat", () =>
    withRetry(
      async () =>
        openai.chat.completions.create({
          model: config.OPENAI_MODEL,
          temperature: 0.2,
          messages,
          tools,
          tool_choice: "auto"
        }),
      {
        maxRetries: config.INTEGRATION_MAX_RETRIES,
        baseDelayMs: config.INTEGRATION_RETRY_BASE_MS
      }
    )
  );

  const choice = completion.choices[0]?.message;
  if (!choice) {
    return { text: "Nao consegui processar agora. Pode repetir, por favor?" };
  }

  const functionCall = choice.tool_calls?.find(
    (call): call is OpenAI.Chat.Completions.ChatCompletionMessageFunctionToolCall =>
      call.type === "function" && call.function.name === "criar_lead_planilha"
  );

  if (functionCall?.function.arguments) {
    const parsed = JSON.parse(functionCall.function.arguments) as LeadPayload;
    return { lead: parsed };
  }

  return { text: choice.content ?? "Perfeito. Pode me passar mais um detalhe para eu concluir sua triagem?" };
}
