import type { FastifyInstance } from "fastify";
import { timingSafeEqual } from "crypto";
import { config } from "../config.js";
import { enqueueIncomingMessage } from "../db.js";
import { normalizeIncomingWebhook } from "../services/whatsapp.js";

function isWebhookAuthorized(requestSecret: string | undefined): boolean {
  if (!requestSecret) return false;

  const expected = Buffer.from(config.WEBHOOK_AUTH_SECRET);
  const received = Buffer.from(requestSecret);
  if (expected.length !== received.length) return false;

  return timingSafeEqual(expected, received);
}

export async function webhookRoutes(app: FastifyInstance): Promise<void> {
  app.post("/webhooks/whatsapp", async (request, reply) => {
    try {
      const authHeader = request.headers["x-webhook-secret"];
      const requestSecret = Array.isArray(authHeader) ? authHeader[0] : authHeader;
      if (!isWebhookAuthorized(requestSecret)) {
        return reply.code(401).send({ ok: false, error: "unauthorized_webhook" });
      }

      const queryCompanyId = Number((request.query as { companyId?: string })?.companyId);
      const headerCompanyId = Number(request.headers["x-company-id"]);
      const payload = request.body as any;

      const companyId = Number.isFinite(queryCompanyId) && queryCompanyId > 0
        ? queryCompanyId
        : Number.isFinite(headerCompanyId) && headerCompanyId > 0
          ? headerCompanyId
          : Number(payload?.companyId) || 1;

      const normalized = normalizeIncomingWebhook(payload, companyId);
      if (!normalized) {
        return reply.code(202).send({ ok: true, ignored: true, reason: "payload sem remetente" });
      }

      const enqueued = await enqueueIncomingMessage({
        companyId,
        messageId: normalized.messageId,
        normalizedPayload: normalized,
        rawPayload: payload
      });

      return reply.code(202).send({ ok: true, queued: true, enqueued });
    } catch (error) {
      request.log.error(error, "Erro processando webhook");
      return reply.code(500).send({ ok: false, error: "internal_error" });
    }
  });
}
