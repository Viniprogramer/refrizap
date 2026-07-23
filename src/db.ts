import { Pool } from "pg";
import { config } from "./config.js";
import type { Company, ConversationStatus, FollowUpTemplate, LeadPayload, ServicePrice } from "./types.js";
import type { LeadState } from "./ai/state/LeadState.js";
export const pool = new Pool({
  connectionString: config.DATABASE_URL
});

export async function initDb(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS companies (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      follow_up_enabled BOOLEAN NOT NULL DEFAULT true,
      destination_type TEXT NOT NULL DEFAULT 'google_sheets',
      destination_webhook_url TEXT,
      owner_whatsapp TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS conversation_states (
      id BIGSERIAL PRIMARY KEY,
      company_id INTEGER NOT NULL REFERENCES companies(id),
      whatsapp_number TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'bot_active',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(company_id, whatsapp_number)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id BIGSERIAL PRIMARY KEY,
      company_id INTEGER NOT NULL REFERENCES companies(id),
      whatsapp_number TEXT NOT NULL,
      direction TEXT NOT NULL,
      content TEXT,
      raw_payload JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS leads (
      id BIGSERIAL PRIMARY KEY,
      company_id INTEGER NOT NULL REFERENCES companies(id),
      whatsapp_number TEXT NOT NULL,
      payload JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

    
    );


    CREATE TABLE IF NOT EXISTS lead_states (
  id BIGSERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id),
  whatsapp_number TEXT NOT NULL,
  lead_state JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, whatsapp_number)
);

    CREATE TABLE IF NOT EXISTS processed_messages (
      id BIGSERIAL PRIMARY KEY,
      company_id INTEGER NOT NULL REFERENCES companies(id),
      message_id TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(company_id, message_id)
    );

    CREATE TABLE IF NOT EXISTS inbound_messages_queue (
      id BIGSERIAL PRIMARY KEY,
      company_id INTEGER NOT NULL REFERENCES companies(id),
      message_id TEXT NOT NULL,
      normalized_payload JSONB NOT NULL,
      raw_payload JSONB,
      status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(company_id, message_id)
    );

    CREATE TABLE IF NOT EXISTS dead_letters (
      id BIGSERIAL PRIMARY KEY,
      source TEXT NOT NULL,
      company_id INTEGER,
      message_id TEXT,
      payload JSONB,
      error TEXT NOT NULL,
      replayed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS integration_events (
      id BIGSERIAL PRIMARY KEY,
      integration TEXT NOT NULL,
      status TEXT NOT NULL,
      duration_ms INTEGER NOT NULL,
      http_status INTEGER,
      error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS service_prices (
      id BIGSERIAL PRIMARY KEY,
      company_id INTEGER NOT NULL REFERENCES companies(id),
      service_code TEXT NOT NULL,
      service_name TEXT NOT NULL,
      price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
      currency TEXT NOT NULL DEFAULT 'BRL',
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(company_id, service_code)
    );

    CREATE TABLE IF NOT EXISTS follow_up_events (
      id BIGSERIAL PRIMARY KEY,
      company_id INTEGER NOT NULL REFERENCES companies(id),
      whatsapp_number TEXT NOT NULL,
      step_number INTEGER,
      template_text TEXT,
      status TEXT NOT NULL,
      error TEXT,
      sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS follow_up_templates (
      id BIGSERIAL PRIMARY KEY,
      company_id INTEGER NOT NULL REFERENCES companies(id),
      step_number INTEGER NOT NULL CHECK (step_number > 0),
      inactivity_minutes INTEGER NOT NULL CHECK (inactivity_minutes > 0),
      template_text TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(company_id, step_number)
    );

    ALTER TABLE dead_letters
    ADD COLUMN IF NOT EXISTS replayed_at TIMESTAMPTZ;

    ALTER TABLE companies
    ADD COLUMN IF NOT EXISTS follow_up_enabled BOOLEAN NOT NULL DEFAULT true;

    ALTER TABLE follow_up_events
    ADD COLUMN IF NOT EXISTS step_number INTEGER;

    ALTER TABLE follow_up_events
    ADD COLUMN IF NOT EXISTS template_text TEXT;

    CREATE INDEX IF NOT EXISTS idx_inbound_messages_queue_ready
      ON inbound_messages_queue (status, next_attempt_at, id);

    CREATE INDEX IF NOT EXISTS idx_dead_letters_lookup
      ON dead_letters (replayed_at, created_at DESC, id DESC);

    CREATE INDEX IF NOT EXISTS idx_integration_events_lookup
      ON integration_events (integration, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_service_prices_company
      ON service_prices (company_id, is_active, service_code);

      CREATE INDEX IF NOT EXISTS idx_lead_states_lookup
    ON lead_states (company_id, whatsapp_number);

    CREATE INDEX IF NOT EXISTS idx_follow_up_events_lookup
      ON follow_up_events (company_id, whatsapp_number, sent_at DESC);

    CREATE INDEX IF NOT EXISTS idx_follow_up_templates_lookup
      ON follow_up_templates (company_id, step_number, is_active);
  `);
}

export async function seedDefaultCompany(): Promise<void> {
  const existing = await pool.query("SELECT id FROM companies WHERE id = 1");
  if (!existing.rowCount || existing.rowCount === 0) {
    await pool.query(
      `INSERT INTO companies (id, name, city, destination_type)
       VALUES (1, 'RefriZap', 'Sua Cidade', 'google_sheets')`
    );
  }

  await pool.query(
    `INSERT INTO service_prices (company_id, service_code, service_name, price_cents, currency, is_active)
     VALUES
       (1, 'higienizacao_hiwall_12k', 'Limpeza de Split Hi-Wall ate 12.000 BTUs', 20000, 'BRL', true),
       (1, 'higienizacao_hiwall_18k_24k', 'Limpeza de Split Hi-Wall de 18.000 a 24.000 BTUs', 25000, 'BRL', true)
     ON CONFLICT (company_id, service_code)
     DO UPDATE SET
       service_name = EXCLUDED.service_name,
       price_cents = EXCLUDED.price_cents,
       currency = EXCLUDED.currency,
       is_active = EXCLUDED.is_active,
       updated_at = NOW()`
  );

  await pool.query(
    `INSERT INTO follow_up_templates (company_id, step_number, inactivity_minutes, template_text, is_active)
     VALUES
       (
         1,
         1,
         120,
         'Oi! Vi que a gente parou no meio da triagem. Se quiser, me responde com uma frase e eu continuo daqui.',
         true
       ),
       (
         1,
         2,
         1440,
         'Passando para lembrar que consigo fechar sua pre-triagem agora e deixar tudo pronto para o engenheiro.',
         true
       ),
       (
         1,
         3,
         4320,
         'Ultimo lembrete: se ainda precisar de atendimento, me chama aqui que eu priorizo seu caso na triagem.',
         true
       )
     ON CONFLICT (company_id, step_number)
     DO UPDATE SET
       inactivity_minutes = EXCLUDED.inactivity_minutes,
       template_text = EXCLUDED.template_text,
       is_active = EXCLUDED.is_active,
       updated_at = NOW()`
  );
}

export async function getCompanyById(companyId: number): Promise<Company | null> {
  const result = await pool.query<Company>(
    `SELECT id, name, city, follow_up_enabled, destination_type, destination_webhook_url, owner_whatsapp
     FROM companies WHERE id = $1`,
    [companyId]
  );

  return result.rows[0] ?? null;
}

export async function getCompanyServicePrices(companyId: number): Promise<ServicePrice[]> {
  const result = await pool.query<ServicePrice>(
    `SELECT service_code, service_name, price_cents, currency, is_active
     FROM service_prices
     WHERE company_id = $1
     ORDER BY service_name ASC`,
    [companyId]
  );

  return result.rows;
}

export async function getCompanyFollowUpTemplates(companyId: number): Promise<FollowUpTemplate[]> {
  const result = await pool.query<FollowUpTemplate>(
    `SELECT step_number, inactivity_minutes, template_text, is_active
     FROM follow_up_templates
     WHERE company_id = $1
     ORDER BY step_number ASC`,
    [companyId]
  );

  return result.rows;
}

export async function setCompanyFollowUpEnabled(companyId: number, enabled: boolean): Promise<void> {
  await pool.query(
    `UPDATE companies
     SET follow_up_enabled = $2
     WHERE id = $1`,
    [companyId, enabled]
  );
}

export async function upsertCompanyFollowUpTemplate(params: {
  companyId: number;
  stepNumber: number;
  inactivityMinutes: number;
  templateText: string;
  isActive?: boolean;
}): Promise<void> {
  await pool.query(
    `INSERT INTO follow_up_templates (company_id, step_number, inactivity_minutes, template_text, is_active)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (company_id, step_number)
     DO UPDATE SET
       inactivity_minutes = EXCLUDED.inactivity_minutes,
       template_text = EXCLUDED.template_text,
       is_active = EXCLUDED.is_active,
       updated_at = NOW()`,
    [
      params.companyId,
      params.stepNumber,
      params.inactivityMinutes,
      params.templateText,
      params.isActive ?? true
    ]
  );
}

export async function upsertCompanyServicePrice(params: {
  companyId: number;
  serviceCode: string;
  serviceName: string;
  priceCents: number;
  currency?: string;
  isActive?: boolean;
}): Promise<void> {
  await pool.query(
    `INSERT INTO service_prices (company_id, service_code, service_name, price_cents, currency, is_active)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (company_id, service_code)
     DO UPDATE SET
       service_name = EXCLUDED.service_name,
       price_cents = EXCLUDED.price_cents,
       currency = EXCLUDED.currency,
       is_active = EXCLUDED.is_active,
       updated_at = NOW()`,
    [
      params.companyId,
      params.serviceCode,
      params.serviceName,
      params.priceCents,
      (params.currency ?? "BRL").toUpperCase(),
      params.isActive ?? true
    ]
  );
}

export async function getConversationStatus(
  companyId: number,
  whatsappNumber: string
): Promise<ConversationStatus> {
  const result = await pool.query<{ status: ConversationStatus }>(
    `SELECT status FROM conversation_states
     WHERE company_id = $1 AND whatsapp_number = $2`,
    [companyId, whatsappNumber]
  );

  return result.rows[0]?.status ?? "bot_active";
}

export async function setConversationStatus(
  companyId: number,
  whatsappNumber: string,
  status: ConversationStatus
): Promise<void> {
  await pool.query(
    `INSERT INTO conversation_states (company_id, whatsapp_number, status)
     VALUES ($1, $2, $3)
     ON CONFLICT (company_id, whatsapp_number)
     DO UPDATE SET status = EXCLUDED.status, updated_at = NOW()`,
    [companyId, whatsappNumber, status]
  );
}

export async function saveMessage(params: {
  companyId: number;
  whatsappNumber: string;
  direction: "inbound" | "outbound";
  content?: string;
  rawPayload?: unknown;
}): Promise<void> {
  await pool.query(
    `INSERT INTO messages (company_id, whatsapp_number, direction, content, raw_payload)
     VALUES ($1, $2, $3, $4, $5)`,
    [params.companyId, params.whatsappNumber, params.direction, params.content ?? null, params.rawPayload ?? null]
  );
}

export async function getRecentMessages(params: {
  companyId: number;
  whatsappNumber: string;
  limit?: number;
}): Promise<Array<{ direction: string; content: string | null }>> {
  const limit = params.limit ?? 10;
  const result = await pool.query<{ direction: string; content: string | null }>(
    `SELECT direction, content
     FROM messages
     WHERE company_id = $1 AND whatsapp_number = $2
     ORDER BY id DESC
     LIMIT $3`,
    [params.companyId, params.whatsappNumber, limit]
  );

  return result.rows.reverse();
}

export async function saveLead(params: {
  companyId: number;
  whatsappNumber: string;
  payload: LeadPayload;
}): Promise<void> {
  await pool.query(
    `INSERT INTO leads (company_id, whatsapp_number, payload)
     VALUES ($1, $2, $3::jsonb)`,
    [params.companyId, params.whatsappNumber, JSON.stringify(params.payload)]
  );
}

export async function tryRegisterMessageId(companyId: number, messageId: string): Promise<boolean> {
  const result = await pool.query(
    `INSERT INTO processed_messages (company_id, message_id)
     VALUES ($1, $2)
     ON CONFLICT (company_id, message_id)
     DO NOTHING`,
    [companyId, messageId]
  );

  return (result.rowCount ?? 0) > 0;
}

export async function enqueueIncomingMessage(params: {
  companyId: number;
  messageId: string;
  normalizedPayload: unknown;
  rawPayload: unknown;
}): Promise<boolean> {
  const result = await pool.query(
    `INSERT INTO inbound_messages_queue (company_id, message_id, normalized_payload, raw_payload)
     VALUES ($1, $2, $3::jsonb, $4::jsonb)
     ON CONFLICT (company_id, message_id)
     DO NOTHING`,
    [params.companyId, params.messageId, JSON.stringify(params.normalizedPayload), JSON.stringify(params.rawPayload)]
  );

  return (result.rowCount ?? 0) > 0;
}

export async function claimNextQueuedMessage(): Promise<
  | {
    id: number;
    companyId: number;
    messageId: string;
    normalizedPayload: unknown;
    rawPayload: unknown;
    attempts: number;
  }
  | null
> {
  const result = await pool.query<{
    id: number;
    company_id: number;
    message_id: string;
    normalized_payload: unknown;
    raw_payload: unknown;
    attempts: number;
  }>(
    `WITH next_job AS (
       SELECT id
       FROM inbound_messages_queue
       WHERE status IN ('pending', 'retry')
         AND next_attempt_at <= NOW()
       ORDER BY id ASC
       FOR UPDATE SKIP LOCKED
       LIMIT 1
     )
     UPDATE inbound_messages_queue q
     SET status = 'processing',
         updated_at = NOW()
     FROM next_job
     WHERE q.id = next_job.id
     RETURNING q.id, q.company_id, q.message_id, q.normalized_payload, q.raw_payload, q.attempts`
  );

  const row = result.rows[0];
  if (!row) return null;

  return {
    id: row.id,
    companyId: row.company_id,
    messageId: row.message_id,
    normalizedPayload: row.normalized_payload,
    rawPayload: row.raw_payload,
    attempts: row.attempts
  };
}

export async function completeQueuedMessage(id: number): Promise<void> {
  await pool.query(
    `UPDATE inbound_messages_queue
     SET status = 'done',
         updated_at = NOW()
     WHERE id = $1`,
    [id]
  );
}

export async function scheduleQueuedMessageRetry(params: {
  id: number;
  attempts: number;
  error: string;
  retryAfterMs: number;
}): Promise<void> {
  await pool.query(
    `UPDATE inbound_messages_queue
     SET status = 'retry',
         attempts = $2,
         last_error = $3,
         next_attempt_at = NOW() + (($4::text || ' milliseconds')::interval),
         updated_at = NOW()
     WHERE id = $1`,
    [params.id, params.attempts, params.error.slice(0, 5000), String(params.retryAfterMs)]
  );
}

export async function markQueuedMessageDeadLetter(params: {
  id: number;
  companyId: number;
  messageId: string;
  payload: unknown;
  error: string;
}): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE inbound_messages_queue
       SET status = 'dead_letter',
           last_error = $2,
           updated_at = NOW()
       WHERE id = $1`,
      [params.id, params.error.slice(0, 5000)]
    );

    await client.query(
      `INSERT INTO dead_letters (source, company_id, message_id, payload, error)
       VALUES ('inbound_messages_queue', $1, $2, $3::jsonb, $4)`,
      [params.companyId, params.messageId, JSON.stringify(params.payload), params.error.slice(0, 5000)]
    );

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getQueueOverview(): Promise<{
  pending: number;
  processing: number;
  retry: number;
  done: number;
  deadLetter: number;
}> {
  const result = await pool.query<{ status: string; count: string }>(
    `SELECT status, COUNT(*)::text AS count
     FROM inbound_messages_queue
     GROUP BY status`
  );

  const counts = {
    pending: 0,
    processing: 0,
    retry: 0,
    done: 0,
    deadLetter: 0
  };

  for (const row of result.rows) {
    const value = Number(row.count);
    if (row.status === "pending") counts.pending = value;
    if (row.status === "processing") counts.processing = value;
    if (row.status === "retry") counts.retry = value;
    if (row.status === "done") counts.done = value;
    if (row.status === "dead_letter") counts.deadLetter = value;
  }

  return counts;
}

export async function getDeadLetters(params?: {
  limit?: number;
  beforeId?: number;
  companyId?: number;
  source?: string;
  onlyUnreplayed?: boolean;
}): Promise<
  Array<{
    id: number;
    source: string;
    companyId: number | null;
    messageId: string | null;
    error: string;
    replayedAt: string | null;
    createdAt: string;
  }>
> {
  const safeLimit = Math.min(Math.max(params?.limit ?? 50, 1), 200);
  const values: Array<number | string> = [];
  const where: string[] = [];

  if (params?.beforeId && Number.isFinite(params.beforeId) && params.beforeId > 0) {
    values.push(params.beforeId);
    where.push(`id < $${values.length}`);
  }

  if (params?.companyId && Number.isFinite(params.companyId) && params.companyId > 0) {
    values.push(params.companyId);
    where.push(`company_id = $${values.length}`);
  }

  if (params?.source) {
    values.push(params.source);
    where.push(`source = $${values.length}`);
  }

  if (params?.onlyUnreplayed) {
    where.push(`replayed_at IS NULL`);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  values.push(safeLimit);

  const result = await pool.query<{
    id: number;
    source: string;
    company_id: number | null;
    message_id: string | null;
    error: string;
    replayed_at: string | null;
    created_at: string;
  }>(
    `SELECT id, source, company_id, message_id, error, replayed_at, created_at
     FROM dead_letters
     ${whereClause}
     ORDER BY id DESC
     LIMIT $${values.length}`,
    values
  );

  return result.rows.map((row) => ({
    id: row.id,
    source: row.source,
    companyId: row.company_id,
    messageId: row.message_id,
    error: row.error,
    replayedAt: row.replayed_at,
    createdAt: row.created_at
  }));
}

export async function getDeadLetterIdsForReplay(params: {
  limit: number;
  source?: string;
  companyId?: number;
  onlyUnreplayed?: boolean;
}): Promise<number[]> {
  const safeLimit = Math.min(Math.max(params.limit, 1), 200);
  const values: Array<number | string> = [];
  const where: string[] = [];

  if (params.source) {
    values.push(params.source);
    where.push(`source = $${values.length}`);
  }

  if (params.companyId && Number.isFinite(params.companyId) && params.companyId > 0) {
    values.push(params.companyId);
    where.push(`company_id = $${values.length}`);
  }

  if (params.onlyUnreplayed !== false) {
    where.push("replayed_at IS NULL");
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  values.push(safeLimit);

  const result = await pool.query<{ id: number }>(
    `SELECT id
     FROM dead_letters
     ${whereClause}
     ORDER BY id DESC
     LIMIT $${values.length}`,
    values
  );

  return result.rows.map((row) => row.id);
}

export async function replayDeadLetter(deadLetterId: number): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const deadLetterResult = await client.query<{
      id: number;
      company_id: number | null;
      message_id: string | null;
      payload: unknown;
    }>(
      `SELECT id, company_id, message_id, payload
       FROM dead_letters
       WHERE id = $1
       FOR UPDATE`,
      [deadLetterId]
    );

    const row = deadLetterResult.rows[0];
    if (!row || !row.company_id || !row.message_id || !row.payload) {
      await client.query("ROLLBACK");
      return false;
    }

    const payload = row.payload as { normalizedPayload?: unknown; rawPayload?: unknown };
    if (!payload.normalizedPayload) {
      await client.query("ROLLBACK");
      return false;
    }

    await client.query(
      `INSERT INTO inbound_messages_queue (
        company_id,
        message_id,
        normalized_payload,
        raw_payload,
        status,
        attempts,
        last_error,
        next_attempt_at,
        updated_at
      )
      VALUES ($1, $2, $3::jsonb, $4::jsonb, 'pending', 0, NULL, NOW(), NOW())
      ON CONFLICT (company_id, message_id)
      DO UPDATE SET
        normalized_payload = EXCLUDED.normalized_payload,
        raw_payload = EXCLUDED.raw_payload,
        status = 'pending',
        attempts = 0,
        last_error = NULL,
        next_attempt_at = NOW(),
        updated_at = NOW()`,
      [row.company_id, row.message_id, JSON.stringify(payload.normalizedPayload), JSON.stringify(payload.rawPayload ?? null)]
    );

    await client.query(
      `UPDATE dead_letters
       SET replayed_at = NOW()
       WHERE id = $1`,
      [deadLetterId]
    );

    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getReliabilityMetrics(): Promise<{
  last24hProcessed: number;
  last24hDeadLetters: number;
  retryBacklog: number;
}> {
  const processedResult = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM inbound_messages_queue
     WHERE status = 'done'
       AND updated_at >= NOW() - INTERVAL '24 hours'`
  );

  const deadLettersResult = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM dead_letters
     WHERE created_at >= NOW() - INTERVAL '24 hours'`
  );

  const retryBacklogResult = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM inbound_messages_queue
     WHERE status = 'retry'`
  );

  return {
    last24hProcessed: Number(processedResult.rows[0]?.count ?? "0"),
    last24hDeadLetters: Number(deadLettersResult.rows[0]?.count ?? "0"),
    retryBacklog: Number(retryBacklogResult.rows[0]?.count ?? "0")
  };
}

export async function recordIntegrationEvent(params: {
  integration: string;
  status: "success" | "error";
  durationMs: number;
  httpStatus?: number;
  error?: string;
}): Promise<void> {
  await pool.query(
    `INSERT INTO integration_events (integration, status, duration_ms, http_status, error)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      params.integration,
      params.status,
      Math.max(0, Math.floor(params.durationMs)),
      params.httpStatus ?? null,
      params.error?.slice(0, 5000) ?? null
    ]
  );
}

export async function getIntegrationMetrics(lastHours = 24): Promise<
  Array<{
    integration: string;
    total: number;
    success: number;
    error: number;
    avgLatencyMs: number;
    p95LatencyMs: number;
  }>
> {
  const parsedHours = Number(lastHours);
  const safeHours = Number.isFinite(parsedHours) ? Math.min(Math.max(parsedHours, 1), 168) : 24;
  const result = await pool.query<{
    integration: string;
    total: string;
    success: string;
    error: string;
    avg_latency_ms: string;
    p95_latency_ms: string;
  }>(
    `SELECT
       integration,
       COUNT(*)::text AS total,
       COUNT(*) FILTER (WHERE status = 'success')::text AS success,
       COUNT(*) FILTER (WHERE status = 'error')::text AS error,
       ROUND(AVG(duration_ms))::text AS avg_latency_ms,
       PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY duration_ms)::text AS p95_latency_ms
     FROM integration_events
     WHERE created_at >= NOW() - (($1::text || ' hours')::interval)
     GROUP BY integration
     ORDER BY integration ASC`,
    [String(safeHours)]
  );

  return result.rows.map((row) => ({
    integration: row.integration,
    total: Number(row.total),
    success: Number(row.success),
    error: Number(row.error),
    avgLatencyMs: Number(row.avg_latency_ms || "0"),
    p95LatencyMs: Number(row.p95_latency_ms || "0")
  }));
}

export async function getLeadQualityMetrics(lastHours = 24): Promise<{
  totalLeads: number;
  triagemCompleta: number;
  triagemIncompleta: number;
  scoreQuente: number;
  scoreMorno: number;
  scoreFrio: number;
  withClosingTriplet: number;
  withTechnicalMinimum: number;
}> {
  const parsedHours = Number(lastHours);
  const safeHours = Number.isFinite(parsedHours) ? Math.min(Math.max(parsedHours, 1), 168) : 24;

  const result = await pool.query<{
    total_leads: string;
    triagem_completa: string;
    triagem_incompleta: string;
    score_quente: string;
    score_morno: string;
    score_frio: string;
    with_closing_triplet: string;
    with_technical_minimum: string;
  }>(
    `SELECT
       COUNT(*)::text AS total_leads,
       COUNT(*) FILTER (WHERE payload->>'triagem_status' = 'completa')::text AS triagem_completa,
       COUNT(*) FILTER (WHERE payload->>'triagem_status' = 'incompleta')::text AS triagem_incompleta,
       COUNT(*) FILTER (WHERE payload->>'lead_score' = 'quente')::text AS score_quente,
       COUNT(*) FILTER (WHERE payload->>'lead_score' = 'morno')::text AS score_morno,
       COUNT(*) FILTER (WHERE payload->>'lead_score' = 'frio')::text AS score_frio,
       COUNT(*) FILTER (
         WHERE COALESCE(NULLIF(payload->>'orcamento_faixa', ''), 'Nao informado') NOT IN ('Nao informado', 'Nao coletado')
           AND COALESCE(NULLIF(payload->>'prazo_execucao', ''), 'Nao informado') NOT IN ('Nao informado', 'Nao coletado')
           AND COALESCE(NULLIF(payload->>'decisor_compra', ''), 'Nao informado') NOT IN ('Nao informado', 'Nao coletado')
       )::text AS with_closing_triplet,
       COUNT(*) FILTER (
         WHERE payload->>'tipo_fluxo' <> 'instalacao_vistoria'
            OR (
              COALESCE(NULLIF(payload->>'detalhes_dimensionamento', ''), 'Nao informado') NOT IN ('Nao informado', 'Nao coletado')
              AND COALESCE(NULLIF(payload->>'logistica_altura', ''), 'Nao informado') NOT IN ('Nao informado', 'Nao coletado')
            )
       )::text AS with_technical_minimum
     FROM leads
     WHERE created_at >= NOW() - (($1::text || ' hours')::interval)`,
    [String(safeHours)]
  );

  const row = result.rows[0];
  return {
    totalLeads: Number(row?.total_leads ?? "0"),
    triagemCompleta: Number(row?.triagem_completa ?? "0"),
    triagemIncompleta: Number(row?.triagem_incompleta ?? "0"),
    scoreQuente: Number(row?.score_quente ?? "0"),
    scoreMorno: Number(row?.score_morno ?? "0"),
    scoreFrio: Number(row?.score_frio ?? "0"),
    withClosingTriplet: Number(row?.with_closing_triplet ?? "0"),
    withTechnicalMinimum: Number(row?.with_technical_minimum ?? "0")
  };
}

export async function getFollowUpCandidates(params: {
  cooldownHours: number;
  maxPerConversation: number;
  limit: number;
}): Promise<Array<{ companyId: number; whatsappNumber: string; lastInboundAt: string; stepNumber: number; templateText: string }>> {
  const cooldownHours = Math.max(1, Math.floor(params.cooldownHours));
  const maxPerConversation = Math.max(1, Math.floor(params.maxPerConversation));
  const limit = Math.min(Math.max(Math.floor(params.limit), 1), 200);

  const result = await pool.query<{
    company_id: number;
    whatsapp_number: string;
    last_inbound_at: string;
    step_number: number;
    template_text: string;
  }>(
    `WITH last_messages AS (
       SELECT DISTINCT ON (m.company_id, m.whatsapp_number)
         m.company_id,
         m.whatsapp_number,
         m.direction,
         m.created_at
       FROM messages m
       ORDER BY m.company_id, m.whatsapp_number, m.created_at DESC
     ),
     followup_stats AS (
       SELECT
         company_id,
         whatsapp_number,
         COUNT(*) FILTER (WHERE status = 'sent') AS sent_count,
         MAX(sent_at) FILTER (WHERE status = 'sent') AS last_sent_at
       FROM follow_up_events
       GROUP BY company_id, whatsapp_number
     ),
     next_steps AS (
       SELECT
         lm.company_id,
         lm.whatsapp_number,
         lm.direction,
         lm.created_at,
         COALESCE(fs.sent_count, 0) + 1 AS step_number,
         fs.last_sent_at
       FROM last_messages lm
       LEFT JOIN followup_stats fs
         ON fs.company_id = lm.company_id
        AND fs.whatsapp_number = lm.whatsapp_number
     )
     SELECT
       ns.company_id,
       ns.whatsapp_number,
       ns.created_at AS last_inbound_at,
       ft.step_number,
       ft.template_text
     FROM next_steps ns
     JOIN companies c
       ON c.id = ns.company_id
      AND c.follow_up_enabled = true
     JOIN follow_up_templates ft
       ON ft.company_id = ns.company_id
      AND ft.step_number = ns.step_number
      AND ft.is_active = true
     LEFT JOIN conversation_states cs
       ON cs.company_id = ns.company_id
      AND cs.whatsapp_number = ns.whatsapp_number
     WHERE ns.direction = 'inbound'
       AND (cs.status IS NULL OR cs.status = 'bot_active')
       AND ns.step_number <= $1
       AND ns.created_at <= NOW() - ((ft.inactivity_minutes::text || ' minutes')::interval)
       AND (
         ns.last_sent_at IS NULL
         OR ns.last_sent_at <= NOW() - (($2::text || ' hours')::interval)
       )
     ORDER BY ns.created_at ASC
     LIMIT $3`,
    [maxPerConversation, String(cooldownHours), limit]
  );

  return result.rows.map((row) => ({
    companyId: row.company_id,
    whatsappNumber: row.whatsapp_number,
    lastInboundAt: row.last_inbound_at,
    stepNumber: row.step_number,
    templateText: row.template_text
  }));
}

export async function recordFollowUpEvent(params: {
  companyId: number;
  whatsappNumber: string;
  stepNumber?: number;
  templateText?: string;
  status: "sent" | "failed";
  error?: string;
}): Promise<void> {
  await pool.query(
    `INSERT INTO follow_up_events (company_id, whatsapp_number, step_number, template_text, status, error)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      params.companyId,
      params.whatsappNumber,
      params.stepNumber ?? null,
      params.templateText ?? null,
      params.status,
      params.error?.slice(0, 5000) ?? null
    ]
  );
}

export async function getFollowUpMetrics(lastHours = 24): Promise<{
  sent: number;
  failed: number;
  distinctConversations: number;
}> {
  const safeHours = Math.min(Math.max(Math.floor(Number(lastHours) || 24), 1), 168);
  const result = await pool.query<{
    sent: string;
    failed: string;
    distinct_conversations: string;
  }>(
    `SELECT
       COUNT(*) FILTER (WHERE status = 'sent')::text AS sent,
       COUNT(*) FILTER (WHERE status = 'failed')::text AS failed,
       COUNT(DISTINCT (company_id, whatsapp_number))::text AS distinct_conversations
     FROM follow_up_events
     WHERE sent_at >= NOW() - (($1::text || ' hours')::interval)`,
    [String(safeHours)]
  );

  const row = result.rows[0];
  return {
    sent: Number(row?.sent ?? "0"),
    failed: Number(row?.failed ?? "0"),
    distinctConversations: Number(row?.distinct_conversations ?? "0")
  };
}
