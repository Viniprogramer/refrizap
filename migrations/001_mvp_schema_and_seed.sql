BEGIN;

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

CREATE INDEX IF NOT EXISTS idx_inbound_messages_queue_ready
  ON inbound_messages_queue (status, next_attempt_at, id);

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

CREATE INDEX IF NOT EXISTS idx_dead_letters_lookup
  ON dead_letters (replayed_at, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS integration_events (
  id BIGSERIAL PRIMARY KEY,
  integration TEXT NOT NULL,
  status TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  http_status INTEGER,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_integration_events_lookup
  ON integration_events (integration, created_at DESC);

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

CREATE INDEX IF NOT EXISTS idx_service_prices_company
  ON service_prices (company_id, is_active, service_code);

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

CREATE INDEX IF NOT EXISTS idx_follow_up_events_lookup
  ON follow_up_events (company_id, whatsapp_number, sent_at DESC);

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

CREATE INDEX IF NOT EXISTS idx_follow_up_templates_lookup
  ON follow_up_templates (company_id, step_number, is_active);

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

INSERT INTO service_prices (company_id, service_code, service_name, price_cents, currency, is_active)
VALUES
  (1, 'higienizacao_hiwall_12k', 'Limpeza de Split Hi-Wall ate 12.000 BTUs', 20000, 'BRL', true),
  (1, 'higienizacao_hiwall_18k_24k', 'Limpeza de Split Hi-Wall de 18.000 a 24.000 BTUs', 25000, 'BRL', true)
ON CONFLICT (company_id, service_code) DO UPDATE SET
  service_name = EXCLUDED.service_name,
  price_cents = EXCLUDED.price_cents,
  currency = EXCLUDED.currency,
  is_active = EXCLUDED.is_active,
  updated_at = NOW();

INSERT INTO follow_up_templates (company_id, step_number, inactivity_minutes, template_text, is_active)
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
ON CONFLICT (company_id, step_number) DO UPDATE SET
  inactivity_minutes = EXCLUDED.inactivity_minutes,
  template_text = EXCLUDED.template_text,
  is_active = EXCLUDED.is_active,
  updated_at = NOW();

COMMIT;
