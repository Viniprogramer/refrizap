import axios from "axios";
import { randomUUID } from "crypto";
import { config } from "../config.js";
import type { NormalizedIncomingMessage } from "../types.js";
import { executeWithIntegrationTelemetry } from "./integrationTelemetry.js";
import { withRetry } from "../utils/resilience.js";

function sanitizeNumber(raw: string): string {
  return raw.replace(/\D/g, "");
}

export async function sendTextMessage(to: string, text: string): Promise<void> {
  const number = sanitizeNumber(to);

  if (config.WHATSAPP_PROVIDER === "evolution") {
    await executeWithIntegrationTelemetry("whatsapp_send_evolution", () =>
      withRetry(
        async () =>
          axios.post(
            `${config.WHATSAPP_API_URL.replace(/\/$/, "")}/message/sendText/${config.WHATSAPP_INSTANCE_ID}`,
            {
              number,
              text
            },
            {
              timeout: config.HTTP_TIMEOUT_MS,
              headers: {
                apikey: config.WHATSAPP_API_TOKEN,
                "Content-Type": "application/json"
              }
            }
          ),
        {
          maxRetries: config.INTEGRATION_MAX_RETRIES,
          baseDelayMs: config.INTEGRATION_RETRY_BASE_MS
        }
      )
    );

    return;
  }

  await executeWithIntegrationTelemetry("whatsapp_send_zapi", () =>
    withRetry(
      async () =>
        axios.post(
          `${config.WHATSAPP_API_URL.replace(/\/$/, "")}/instances/${config.WHATSAPP_INSTANCE_ID}/token/${config.WHATSAPP_API_TOKEN}/send-text`,
          {
            phone: number,
            message: text
          },
          {
            timeout: config.HTTP_TIMEOUT_MS
          }
        ),
      {
        maxRetries: config.INTEGRATION_MAX_RETRIES,
        baseDelayMs: config.INTEGRATION_RETRY_BASE_MS
      }
    )
  );
}

function extractText(payload: any): string | undefined {
  return (
    payload?.text?.message ||
    payload?.message?.conversation ||
    payload?.message?.extendedTextMessage?.text ||
    payload?.data?.message?.conversation ||
    payload?.data?.message?.extendedTextMessage?.text ||
    payload?.body ||
    payload?.message ||
    undefined
  );
}

function detectType(payload: any): "text" | "audio" | "image" | "document" {
  const rawType = String(
    payload?.messageType ||
      payload?.type ||
      payload?.data?.messageType ||
      payload?.data?.message?.audioMessage?.mimetype ||
      ""
  ).toLowerCase();

  if (rawType.includes("audio") || payload?.audio || payload?.data?.message?.audioMessage) {
    return "audio";
  }
  if (rawType.includes("image") || payload?.image || payload?.data?.message?.imageMessage) {
    return "image";
  }
  if (rawType.includes("document") || payload?.document || payload?.data?.message?.documentMessage) {
    return "document";
  }
  return "text";
}

function extractMediaUrl(payload: any): string | undefined {
  return (
    payload?.audio?.url ||
    payload?.image?.url ||
    payload?.document?.url ||
    payload?.data?.message?.audioMessage?.url ||
    payload?.data?.message?.imageMessage?.url ||
    payload?.data?.message?.documentMessage?.url ||
    payload?.mediaUrl ||
    undefined
  );
}

function extractFrom(payload: any): string {
  const raw =
    payload?.from ||
    payload?.phone ||
    payload?.key?.remoteJid ||
    payload?.data?.key?.remoteJid ||
    payload?.data?.key?.participant ||
    "";

  return sanitizeNumber(String(raw));
}

export function normalizeIncomingWebhook(payload: any, companyId: number): NormalizedIncomingMessage | null {
  const from = extractFrom(payload);
  if (!from) return null;

  const type = detectType(payload);
  const text = extractText(payload);
  const mediaUrl = extractMediaUrl(payload);

  return {
    messageId:
      payload?.id || payload?.messageId || payload?.data?.key?.id || payload?.data?.id || randomUUID(),
    companyId,
    from,
    senderName: payload?.pushName || payload?.senderName || payload?.data?.pushName,
    type,
    text,
    mediaUrl,
    mimeType:
      payload?.mimetype ||
      payload?.audio?.mimetype ||
      payload?.document?.mimetype ||
      payload?.data?.message?.audioMessage?.mimetype ||
      payload?.data?.message?.documentMessage?.mimetype
  };
}
