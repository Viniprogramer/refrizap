import Fastify from "fastify";
import { config } from "./config.js";
import { initDb, seedDefaultCompany } from "./db.js";
import { opsRoutes } from "./routes/ops.js";
import { startFollowUpWorker, stopFollowUpWorker } from "./services/followUp.js";
import { webhookRoutes } from "./routes/webhook.js";
import { startInboundQueueWorker, stopInboundQueueWorker } from "./services/queue.js";

async function bootstrap(): Promise<void> {
  await initDb();
  await seedDefaultCompany();

  const app = Fastify({ logger: true });

  app.get("/health", async () => ({ ok: true, service: "refrizap-mvp" }));
  await app.register(webhookRoutes);
  await app.register(opsRoutes);

  app.addHook("onClose", async () => {
    stopInboundQueueWorker();
    stopFollowUpWorker();
  });

  startInboundQueueWorker();
  startFollowUpWorker();

  await app.listen({ port: config.PORT, host: "0.0.0.0" });
}

bootstrap().catch((error) => {
  console.error("Falha ao iniciar API", error);
  process.exit(1);
});
