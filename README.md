# RefriZap MVP v1.0

Microsservico SaaS self-hosted para atendimento WhatsApp com IA (HVAC-R), triagem tecnica remota, handoff humano e exportacao estruturada de leads.

## Stack

- Node.js + TypeScript + Fastify
- OpenAI `gpt-4o-mini` (chat) + Whisper (transcricao de audio)
- PostgreSQL (sessao, mute/handoff, historico, leads)
- WhatsApp Provider: Evolution API ou Z-API
- Destino dos dados:
  - Google Sheets via webhook (Make/n8n)
  - WhatsApp do dono da empresa
- Upload de anexos para URL publica via S3 (opcional)

## Requisitos

- Node.js 20+
- PostgreSQL 14+

## Setup

1. Instale dependencias:

```bash
npm install
```

2. Crie o arquivo `.env` a partir de `.env.example`.

3. Execute as migrations SQL (schema + seed de teste):

```bash
npm run db:migrate
```

4. Opcional: inicializacao rapida do banco sem versionamento de migration:

```bash
npm run db:init
```

5. Rode em desenvolvimento:

```bash
npm run dev
```

6. Build de producao:

```bash
npm run build
npm start
```

## Webhook

Endpoint principal:

`POST /webhooks/whatsapp`

Autenticacao obrigatoria:

- Header `x-webhook-secret` deve ser igual ao `WEBHOOK_AUTH_SECRET`.
- Se invalido, retorna `401 unauthorized_webhook`.

Como informar empresa (`companyId`):

- Query string: `/webhooks/whatsapp?companyId=1`
- Header: `x-company-id: 1`
- Payload: `{ "companyId": 1, ... }`

Fallback automatico: empresa `1`.

## Idempotencia por messageId

- O sistema registra cada `messageId` na tabela `processed_messages`.
- Restricao unica: `(company_id, message_id)`.
- Se a mesma mensagem chegar novamente, o processamento e ignorado antes de qualquer acao de negocio.

## Function Calling

A IA recebe a tool `criar_lead_planilha` e, ao acionar, o backend:

1. Salva lead no banco
2. Dispara para destino configurado (Sheets ou WhatsApp dono)
3. Muda conversa para `human_mode`
4. Envia mensagem final de handoff ao cliente

Campos esperados no lead:

- `cliente_nome`
- `categoria_lead` (obrigatorio)
- `tipo_servico` (obrigatorio)
- `detalhes_dimensionamento`
- `compatibilidade_gas`
- `logistica_altura`
- `url_documento_midia`
- `resumo_engenharia` (obrigatorio)

## Mute / Handoff

Tabela: `conversation_states`

- `bot_active`: bot responde normalmente
- `human_mode`: webhook ignora processamento para liberar atendimento humano

Mudanca para `human_mode` ocorre quando:

- IA aciona `criar_lead_planilha`
- Cliente pede humano/atendente (regra de urgencia)
- Cliente envia PDF tecnico (regra de urgencia)

## Anexos

- Se houver S3 configurado: baixa midia e publica URL
- Se nao houver S3: usa URL original recebida no webhook
- URL final segue para `url_documento_midia`

## Desvio de destino (saida multipla)

Configurado por empresa na tabela `companies`:

- `destination_type = google_sheets`
  - Exige `destination_webhook_url`
  - Envia POST com colunas:
    - Data/Hora, WhatsApp, Categoria, Servico, Metragem/Sistema, Gas, Altura/Andaime, Link Midia, Resumo IA

- `destination_type = whatsapp_owner`
  - Exige `owner_whatsapp`
  - Formata lead e envia como texto para o celular do dono

## SQL util para configurar empresa

```sql
UPDATE companies
SET destination_type = 'google_sheets',
    destination_webhook_url = 'https://seu-webhook-make-ou-n8n'
WHERE id = 1;

UPDATE companies
SET destination_type = 'whatsapp_owner',
    owner_whatsapp = '5511999999999'
WHERE id = 1;
```

## Observacoes importantes

- Mapeamento de payload de webhook varia por provider e versao. O normalizador atual cobre formatos comuns de Evolution e Z-API, mas pode precisar ajuste fino para seu payload real.
- O endpoint de envio de mensagem da Z-API pode variar conforme plano/versao.
- Para producao, recomenda-se adicionar autenticao do webhook, idempotencia por `messageId`, retry de integracoes e observabilidade (tracing + alertas).
