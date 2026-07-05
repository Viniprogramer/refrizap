BEGIN;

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

INSERT INTO companies (id, name, city, destination_type, destination_webhook_url, owner_whatsapp)
VALUES
  (
    1,
    'RefriZap Teste',
    'Sao Paulo',
    'google_sheets',
    'https://hook.make.com/SEU_WEBHOOK_AQUI',
    '5511999999999'
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  city = EXCLUDED.city,
  destination_type = EXCLUDED.destination_type,
  destination_webhook_url = EXCLUDED.destination_webhook_url,
  owner_whatsapp = EXCLUDED.owner_whatsapp;

COMMIT;
