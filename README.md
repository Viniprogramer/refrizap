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

Processamento assíncrono:

- O endpoint apenas valida/enfileira (`202`) e retorna rapido.
- O worker interno consome a fila e processa a mensagem.
- Em falhas, o sistema aplica retry com backoff.
- Ao exceder tentativas maximas, a mensagem vai para dead-letter.

Como informar empresa (`companyId`):

- Query string: `/webhooks/whatsapp?companyId=1`
- Header: `x-company-id: 1`
- Payload: `{ "companyId": 1, ... }`

Fallback automatico: empresa `1`.

## Idempotencia por messageId

- O sistema registra cada `messageId` na tabela `inbound_messages_queue`.
- Restricao unica: `(company_id, message_id)`.
- Se a mesma mensagem chegar novamente, o enqueue e ignorado antes de qualquer acao de negocio.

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
- `orcamento_faixa`
- `prazo_execucao`
- `decisor_compra`
- `equipamento_modelo`
- `capacidade_btu`
- `sintoma_principal`
- `local_problema`
- `impacto_urgencia`
- `diagnostico_provavel`
- `confianca_diagnostico` (baixa, media, alta)
- `proximo_passo_recomendado`
- `necessita_handoff_humano`
- `ambiente_trabalho`
- `local_aparelho`
- `necessidade_escada_andaime`
- `foto_local_status`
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

Com a camada de diagnostico, o backend respeita `necessita_handoff_humano`:

- `true`: conversa muda para `human_mode`.
- `false`: relatorio e lead sao enviados, mas o bot pode continuar ativo no chat.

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

## Endpoints operacionais (fila, dead-letter e metricas)

Autenticacao obrigatoria:

- Header `x-ops-secret` deve ser igual ao `OPS_AUTH_SECRET`.
- Se `OPS_AUTH_SECRET` nao for definido, usa fallback para `WEBHOOK_AUTH_SECRET`.

Endpoints:

- `GET /ops/queue` - resumo de status da fila.
- `GET /ops/metrics?lastHours=24` - metricas de confiabilidade + latencia/sucesso por integracao.
- `GET /ops/dead-letters?limit=50&beforeId=1000&companyId=1&source=inbound_messages_queue&onlyUnreplayed=true` - lista paginada e filtrada.
- `POST /ops/dead-letters/:id/replay` - reenfileira item para novo processamento.
- `POST /ops/dead-letters/replay` - replay em lote com filtros.
- `GET /ops/companies/:companyId/service-prices` - lista precos fixos da empresa.
- `POST /ops/companies/:companyId/service-prices` - cria/atualiza preco fixo da empresa.
- `GET /ops/companies/:companyId/follow-up` - consulta status e templates de follow-up da empresa.
- `PATCH /ops/companies/:companyId/follow-up` - pausa/reativa follow-up da empresa.
- `POST /ops/companies/:companyId/follow-up/templates` - cria/atualiza template por etapa.

Payload exemplo para replay em lote:

```json
{
  "limit": 20,
  "source": "inbound_messages_queue",
  "companyId": 1,
  "onlyUnreplayed": true
}
```

Payload exemplo para cadastrar/atualizar preco fixo:

```json
{
  "serviceCode": "higienizacao_hiwall_12k",
  "serviceName": "Limpeza de Split Hi-Wall ate 12.000 BTUs",
  "priceCents": 22000,
  "currency": "BRL",
  "isActive": true
}
```

## Precos fixos por empresa

- A IA usa os precos cadastrados na tabela `service_prices` para responder valores fixos de higienizacao.
- Se a empresa nao tiver precos ativos em BRL, o sistema usa fallback padrao do produto.

## Qualidade da triagem

- No handoff, o backend enriquece o lead com:
  - `tipo_fluxo` (manutencao_reparo, pmoc_empresas, instalacao_vistoria, outros)
  - `lead_score` (quente, morno, frio)
  - `triagem_status` (completa, incompleta)
  - `pendencias_triagem` (lista de itens faltantes)
- A triagem continua nao bloqueante: se o cliente nao souber algo tecnico, o lead segue com pendencias registradas.
- O endpoint `GET /ops/metrics` passa a incluir `leadQuality` para acompanhar completude e qualidade dos leads.

## Follow-up automatico

- O sistema envia follow-up por etapas (cadencia padrao: 2h, 24h, 72h) em conversas sem resposta.
- Regras de envio:
  - ultima mensagem da conversa precisa ser inbound (cliente);
  - conversa deve estar em `bot_active`;
  - empresa precisa estar com `follow_up_enabled = true`;
  - etapa do follow-up precisa estar ativa na tabela `follow_up_templates`;
  - inatividade minima por etapa (`inactivity_minutes` do template);
  - respeita cooldown entre follow-ups (`FOLLOW_UP_COOLDOWN_HOURS`, configuracao global);
  - respeita limite maximo por conversa (`FOLLOW_UP_MAX_PER_CONVERSATION`).
- As metricas do endpoint `GET /ops/metrics` agora incluem `followUp` (sent, failed, distinctConversations).

Payload exemplo para pausar follow-up de uma empresa:

```json
{
  "enabled": false
}
```

Payload exemplo para editar template de etapa:

```json
{
  "stepNumber": 2,
  "inactivityMinutes": 1440,
  "templateText": "Se ainda precisar de ajuda, consigo concluir sua triagem agora.",
  "isActive": true
}
```

## Observacoes importantes

- Mapeamento de payload de webhook varia por provider e versao. O normalizador atual cobre formatos comuns de Evolution e Z-API, mas pode precisar ajuste fino para seu payload real.
- O endpoint de envio de mensagem da Z-API pode variar conforme plano/versao.
- Para producao, recomenda-se adicionar autenticao do webhook, idempotencia por `messageId`, retry de integracoes e observabilidade (tracing + alertas).
