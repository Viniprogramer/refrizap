import { pool } from "../db.js";
import type { LeadState } from "../ai/state/LeadState.js";

export async function getLeadState(
  companyId: number,
  whatsappNumber: string
): Promise<LeadState | null> {
  const result = await pool.query(
    `
    SELECT lead_state
    FROM lead_states
    WHERE company_id = $1
      AND whatsapp_number = $2
    `,
    [companyId, whatsappNumber]
  );

  if (result.rows.length === 0) {
    return null;
  }

  return result.rows[0].lead_state as LeadState;
}

export async function saveLeadState(
  companyId: number,
  whatsappNumber: string,
  state: LeadState
): Promise<void> {
  await pool.query(
    `
    INSERT INTO lead_states (
      company_id,
      whatsapp_number,
      lead_state
    )
    VALUES ($1, $2, $3)
    ON CONFLICT (company_id, whatsapp_number)
    DO UPDATE SET
      lead_state = EXCLUDED.lead_state,
      updated_at = NOW()
    `,
    [companyId, whatsappNumber, JSON.stringify(state)]
  );
}

export async function deleteLeadState(
  companyId: number,
  whatsappNumber: string
): Promise<void> {
  await pool.query(
    `
    DELETE FROM lead_states
    WHERE company_id = $1
      AND whatsapp_number = $2
    `,
    [companyId, whatsappNumber]
  );
}