import OpenAI from "openai";
import { config } from "../../config.js";
import { executeWithIntegrationTelemetry } from "../../services/integrationTelemetry.js";
import { withRetry } from "../../utils/resilience.js";

const openai = new OpenAI({
  apiKey: config.OPENAI_API_KEY
});

export async function createChatCompletion(params: OpenAI.Chat.Completions.ChatCompletionCreateParams) {
  return executeWithIntegrationTelemetry("openai_chat", () =>
    withRetry(
      async () => openai.chat.completions.create(params),
      {
        maxRetries: config.INTEGRATION_MAX_RETRIES,
        baseDelayMs: config.INTEGRATION_RETRY_BASE_MS
      }
    )
  );
}

export { openai };