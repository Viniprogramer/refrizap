import OpenAI from "openai";
import { toFile } from "openai/uploads";
import { randomUUID } from "crypto";
import { config } from "../config.js";
import { REFRIZAP_SYSTEM_PROMPT } from "../prompts/systemPrompt.js";
import type { Company, LeadPayload } from "../types.js";
import { downloadMedia } from "./storage.js";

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

function companyPrompt(company: Company): string {
  return REFRIZAP_SYSTEM_PROMPT.replace("{{nome_da_empresa}}", company.name).replace(
    "{{cidade_da_empresa}}",
    company.city
  );
}

export async function transcribeAudioFromUrl(url: string, mimeType = "audio/ogg"): Promise<string> {
  const buffer = await downloadMedia(url);
  const file = await toFile(buffer, `audio-${randomUUID()}.ogg`, { type: mimeType });

  const transcript = await openai.audio.transcriptions.create({
    model: "whisper-1",
    file
  });

  return transcript.text;
}

export async function runRefriZapAgent(params: {
  company: Company;
  customerMessage: string;
  history: Array<{ direction: string; content: string | null }>;
  mediaUrl?: string;
}): Promise<{ text?: string; lead?: LeadPayload }> {
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    {
      role: "system",
      content: companyPrompt(params.company)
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

  const completion = await openai.chat.completions.create({
    model: config.OPENAI_MODEL,
    temperature: 0.2,
    messages,
    tools,
    tool_choice: "auto"
  });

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
