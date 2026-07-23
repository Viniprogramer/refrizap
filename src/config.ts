import "dotenv/config";
import { z } from "zod";

const booleanFromEnv = z.preprocess((value) => {
  if (typeof value === "string") {
    return value.toLowerCase() === "true";
  }
  return value;
}, z.boolean());

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(3000),
  HTTP_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
  INTEGRATION_MAX_RETRIES: z.coerce.number().int().min(0).default(3),
  INTEGRATION_RETRY_BASE_MS: z.coerce.number().int().positive().default(500),
  QUEUE_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(1000),
  QUEUE_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  FOLLOW_UP_ENABLED: booleanFromEnv.default(true),
  FOLLOW_UP_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(60000),
  FOLLOW_UP_COOLDOWN_HOURS: z.coerce.number().int().positive().default(24),
  FOLLOW_UP_MAX_PER_CONVERSATION: z.coerce.number().int().positive().default(2),
  FOLLOW_UP_BATCH_SIZE: z.coerce.number().int().positive().default(20),
  DATABASE_URL: z.string().min(1),
  WEBHOOK_AUTH_SECRET: z.string().min(1),
  OPS_AUTH_SECRET: z.string().optional(),
  OPENAI_API_KEY: z.string().min(1),
  OPENAI_MODEL: z.string().default("gpt-4o-mini"),

  WHATSAPP_PROVIDER: z.enum(["evolution", "zapi"]).default("evolution"),
  WHATSAPP_API_URL: z.string().min(1),
  WHATSAPP_API_TOKEN: z.string().min(1),
  WHATSAPP_INSTANCE_ID: z.string().min(1),

  S3_REGION: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),

  PUBLIC_MEDIA_BASE_URL: z.string().optional()
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n");
  throw new Error(`Variaveis de ambiente invalidas:\n${issues}`);
}

export const config = parsed.data;
