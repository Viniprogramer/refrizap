import { timingSafeEqual } from "crypto";
import type { FastifyInstance } from "fastify";
import { config } from "../config.js";
import {
  getDeadLetterIdsForReplay,
  getDeadLetters,
  getCompanyById,
  getCompanyFollowUpTemplates,
  getCompanyServicePrices,
  getFollowUpMetrics,
  getIntegrationMetrics,
  getLeadQualityMetrics,
  getQueueOverview,
  getReliabilityMetrics,
  replayDeadLetter,
  setCompanyFollowUpEnabled,
  upsertCompanyFollowUpTemplate,
  upsertCompanyServicePrice
} from "../db.js";

function isOpsAuthorized(requestSecret: string | undefined): boolean {
  const expectedSecret = config.OPS_AUTH_SECRET || config.WEBHOOK_AUTH_SECRET;
  if (!requestSecret) return false;

  const expected = Buffer.from(expectedSecret);
  const received = Buffer.from(requestSecret);
  if (expected.length !== received.length) return false;

  return timingSafeEqual(expected, received);
}

export async function opsRoutes(app: FastifyInstance): Promise<void> {
  app.get("/ops/queue", async (request, reply) => {
    const authHeader = request.headers["x-ops-secret"];
    const requestSecret = Array.isArray(authHeader) ? authHeader[0] : authHeader;
    if (!isOpsAuthorized(requestSecret)) {
      return reply.code(401).send({ ok: false, error: "unauthorized_ops" });
    }

    const overview = await getQueueOverview();
    return reply.send({ ok: true, queue: overview });
  });

  app.get("/ops/metrics", async (request, reply) => {
    const authHeader = request.headers["x-ops-secret"];
    const requestSecret = Array.isArray(authHeader) ? authHeader[0] : authHeader;
    if (!isOpsAuthorized(requestSecret)) {
      return reply.code(401).send({ ok: false, error: "unauthorized_ops" });
    }

    const rawHours = Number((request.query as { lastHours?: string })?.lastHours || "24");
    const lastHours = Number.isFinite(rawHours) && rawHours > 0 ? rawHours : 24;
    const metrics = await getReliabilityMetrics();
    const integrations = await getIntegrationMetrics(lastHours);
    const leadQuality = await getLeadQualityMetrics(lastHours);
    const followUp = await getFollowUpMetrics(lastHours);
    return reply.send({ ok: true, metrics, integrations, leadQuality, followUp, windowHours: lastHours });
  });

  app.get("/ops/dead-letters", async (request, reply) => {
    const authHeader = request.headers["x-ops-secret"];
    const requestSecret = Array.isArray(authHeader) ? authHeader[0] : authHeader;
    if (!isOpsAuthorized(requestSecret)) {
      return reply.code(401).send({ ok: false, error: "unauthorized_ops" });
    }

    const query = request.query as {
      limit?: string;
      beforeId?: string;
      companyId?: string;
      source?: string;
      onlyUnreplayed?: string;
    };

    const rawLimit = Number(query.limit || "50");
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 50;
    const beforeId = Number(query.beforeId || "0");
    const companyId = Number(query.companyId || "0");
    const onlyUnreplayed = query.onlyUnreplayed === "true";

    const items = await getDeadLetters({
      limit,
      beforeId: Number.isFinite(beforeId) && beforeId > 0 ? beforeId : undefined,
      companyId: Number.isFinite(companyId) && companyId > 0 ? companyId : undefined,
      source: query.source,
      onlyUnreplayed
    });

    const nextCursor = items.length > 0 ? items[items.length - 1]?.id : null;
    return reply.send({ ok: true, deadLetters: items, nextCursor });
  });

  app.post("/ops/dead-letters/:id/replay", async (request, reply) => {
    const authHeader = request.headers["x-ops-secret"];
    const requestSecret = Array.isArray(authHeader) ? authHeader[0] : authHeader;
    if (!isOpsAuthorized(requestSecret)) {
      return reply.code(401).send({ ok: false, error: "unauthorized_ops" });
    }

    const id = Number((request.params as { id?: string })?.id);
    if (!Number.isFinite(id) || id <= 0) {
      return reply.code(400).send({ ok: false, error: "invalid_dead_letter_id" });
    }

    const replayed = await replayDeadLetter(id);
    if (!replayed) {
      return reply.code(404).send({ ok: false, error: "dead_letter_not_replayable" });
    }

    return reply.send({ ok: true, replayed: true, deadLetterId: id });
  });

  app.post("/ops/dead-letters/replay", async (request, reply) => {
    const authHeader = request.headers["x-ops-secret"];
    const requestSecret = Array.isArray(authHeader) ? authHeader[0] : authHeader;
    if (!isOpsAuthorized(requestSecret)) {
      return reply.code(401).send({ ok: false, error: "unauthorized_ops" });
    }

    const body = (request.body as {
      limit?: number;
      source?: string;
      companyId?: number;
      onlyUnreplayed?: boolean;
    }) || { limit: 20 };

    const rawLimit = Number(body.limit ?? 20);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 20;
    const companyId = Number(body.companyId ?? 0);

    const ids = await getDeadLetterIdsForReplay({
      limit,
      source: body.source,
      companyId: Number.isFinite(companyId) && companyId > 0 ? companyId : undefined,
      onlyUnreplayed: body.onlyUnreplayed
    });

    const replayedIds: number[] = [];
    const failedIds: number[] = [];

    for (const id of ids) {
      try {
        const ok = await replayDeadLetter(id);
        if (ok) {
          replayedIds.push(id);
        } else {
          failedIds.push(id);
        }
      } catch {
        failedIds.push(id);
      }
    }

    return reply.send({
      ok: true,
      requested: ids.length,
      replayed: replayedIds.length,
      failed: failedIds.length,
      replayedIds,
      failedIds
    });
  });

  app.get("/ops/companies/:companyId/service-prices", async (request, reply) => {
    const authHeader = request.headers["x-ops-secret"];
    const requestSecret = Array.isArray(authHeader) ? authHeader[0] : authHeader;
    if (!isOpsAuthorized(requestSecret)) {
      return reply.code(401).send({ ok: false, error: "unauthorized_ops" });
    }

    const companyId = Number((request.params as { companyId?: string })?.companyId);
    if (!Number.isFinite(companyId) || companyId <= 0) {
      return reply.code(400).send({ ok: false, error: "invalid_company_id" });
    }

    const prices = await getCompanyServicePrices(companyId);
    return reply.send({ ok: true, companyId, servicePrices: prices });
  });

  app.post("/ops/companies/:companyId/service-prices", async (request, reply) => {
    const authHeader = request.headers["x-ops-secret"];
    const requestSecret = Array.isArray(authHeader) ? authHeader[0] : authHeader;
    if (!isOpsAuthorized(requestSecret)) {
      return reply.code(401).send({ ok: false, error: "unauthorized_ops" });
    }

    const companyId = Number((request.params as { companyId?: string })?.companyId);
    if (!Number.isFinite(companyId) || companyId <= 0) {
      return reply.code(400).send({ ok: false, error: "invalid_company_id" });
    }

    const body = (request.body as {
      serviceCode?: string;
      serviceName?: string;
      priceCents?: number;
      currency?: string;
      isActive?: boolean;
    }) || {};

    const serviceCode = (body.serviceCode ?? "").trim();
    const serviceName = (body.serviceName ?? "").trim();
    const priceCents = Number(body.priceCents);

    if (!serviceCode || !serviceName || !Number.isFinite(priceCents) || priceCents < 0) {
      return reply.code(400).send({
        ok: false,
        error: "invalid_service_price_payload",
        expected: {
          serviceCode: "string",
          serviceName: "string",
          priceCents: "number >= 0",
          currency: "string opcional",
          isActive: "boolean opcional"
        }
      });
    }

    await upsertCompanyServicePrice({
      companyId,
      serviceCode,
      serviceName,
      priceCents,
      currency: body.currency,
      isActive: body.isActive
    });

    const prices = await getCompanyServicePrices(companyId);
    return reply.send({ ok: true, companyId, servicePrices: prices });
  });

  app.get("/ops/companies/:companyId/follow-up", async (request, reply) => {
    const authHeader = request.headers["x-ops-secret"];
    const requestSecret = Array.isArray(authHeader) ? authHeader[0] : authHeader;
    if (!isOpsAuthorized(requestSecret)) {
      return reply.code(401).send({ ok: false, error: "unauthorized_ops" });
    }

    const companyId = Number((request.params as { companyId?: string })?.companyId);
    if (!Number.isFinite(companyId) || companyId <= 0) {
      return reply.code(400).send({ ok: false, error: "invalid_company_id" });
    }

    const company = await getCompanyById(companyId);
    if (!company) {
      return reply.code(404).send({ ok: false, error: "company_not_found" });
    }

    const templates = await getCompanyFollowUpTemplates(companyId);
    return reply.send({
      ok: true,
      companyId,
      followUpEnabled: company.follow_up_enabled,
      templates
    });
  });

  app.patch("/ops/companies/:companyId/follow-up", async (request, reply) => {
    const authHeader = request.headers["x-ops-secret"];
    const requestSecret = Array.isArray(authHeader) ? authHeader[0] : authHeader;
    if (!isOpsAuthorized(requestSecret)) {
      return reply.code(401).send({ ok: false, error: "unauthorized_ops" });
    }

    const companyId = Number((request.params as { companyId?: string })?.companyId);
    if (!Number.isFinite(companyId) || companyId <= 0) {
      return reply.code(400).send({ ok: false, error: "invalid_company_id" });
    }

    const body = (request.body as { enabled?: boolean }) || {};
    if (typeof body.enabled !== "boolean") {
      return reply.code(400).send({
        ok: false,
        error: "invalid_follow_up_payload",
        expected: { enabled: "boolean" }
      });
    }

    await setCompanyFollowUpEnabled(companyId, body.enabled);
    const company = await getCompanyById(companyId);
    return reply.send({ ok: true, companyId, followUpEnabled: company?.follow_up_enabled ?? body.enabled });
  });

  app.post("/ops/companies/:companyId/follow-up/templates", async (request, reply) => {
    const authHeader = request.headers["x-ops-secret"];
    const requestSecret = Array.isArray(authHeader) ? authHeader[0] : authHeader;
    if (!isOpsAuthorized(requestSecret)) {
      return reply.code(401).send({ ok: false, error: "unauthorized_ops" });
    }

    const companyId = Number((request.params as { companyId?: string })?.companyId);
    if (!Number.isFinite(companyId) || companyId <= 0) {
      return reply.code(400).send({ ok: false, error: "invalid_company_id" });
    }

    const body = (request.body as {
      stepNumber?: number;
      inactivityMinutes?: number;
      templateText?: string;
      isActive?: boolean;
    }) || {};

    const stepNumber = Number(body.stepNumber);
    const inactivityMinutes = Number(body.inactivityMinutes);
    const templateText = (body.templateText ?? "").trim();

    if (!Number.isFinite(stepNumber) || stepNumber <= 0 || !Number.isFinite(inactivityMinutes) || inactivityMinutes <= 0 || !templateText) {
      return reply.code(400).send({
        ok: false,
        error: "invalid_follow_up_template_payload",
        expected: {
          stepNumber: "number > 0",
          inactivityMinutes: "number > 0",
          templateText: "string",
          isActive: "boolean opcional"
        }
      });
    }

    await upsertCompanyFollowUpTemplate({
      companyId,
      stepNumber,
      inactivityMinutes,
      templateText,
      isActive: body.isActive
    });

    const templates = await getCompanyFollowUpTemplates(companyId);
    return reply.send({ ok: true, companyId, templates });
  });
}
