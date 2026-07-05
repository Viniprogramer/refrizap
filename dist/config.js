import "dotenv/config";
import { z } from "zod";
const envSchema = z.object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().default(3000),
    DATABASE_URL: z.string().min(1),
    WEBHOOK_AUTH_SECRET: z.string().min(1),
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
