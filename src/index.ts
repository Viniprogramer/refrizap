import Fastify from "fastify";
import { config } from "./config.js";
import { initDb, seedDefaultCompany } from "./db.js";
import { webhookRoutes } from "./routes/webhook.js";

async function bootstrap(): Promise<void> {
  await initDb();
  await seedDefaultCompany();

  const app = Fastify({ logger: true });

  app.get("/health", async () => ({ ok: true, service: "refrizap-mvp" }));
  await app.register(webhookRoutes);

  await app.listen({ port: config.PORT, host: "0.0.0.0" });
}

bootstrap().catch((error) => {
  console.error("Falha ao iniciar API", error);
  process.exit(1);
});
