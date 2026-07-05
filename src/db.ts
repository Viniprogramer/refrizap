import { Pool } from "pg";
import { config } from "./config.js";
import type { Company, ConversationStatus, LeadPayload } from "./types.js";

export const pool = new Pool({
  connectionString: config.DATABASE_URL
});

export async function initDb(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS companies (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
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

    CREATE TABLE IF NOT EXISTS processed_messages (
      id BIGSERIAL PRIMARY KEY,
      company_id INTEGER NOT NULL REFERENCES companies(id),
      message_id TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(company_id, message_id)
    );
  `);
}

export async function seedDefaultCompany(): Promise<void> {
  const existing = await pool.query("SELECT id FROM companies WHERE id = 1");
  if (existing.rowCount && existing.rowCount > 0) return;

  await pool.query(
    `INSERT INTO companies (id, name, city, destination_type)
     VALUES (1, 'RefriZap', 'Sua Cidade', 'google_sheets')`
  );
}

export async function getCompanyById(companyId: number): Promise<Company | null> {
  const result = await pool.query<Company>(
    `SELECT id, name, city, destination_type, destination_webhook_url, owner_whatsapp
     FROM companies WHERE id = $1`,
    [companyId]
  );

  return result.rows[0] ?? null;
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
