import { initDb, seedDefaultCompany } from "../db.js";

async function run(): Promise<void> {
  await initDb();
  await seedDefaultCompany();
  console.log("Banco inicializado com sucesso.");
  process.exit(0);
}

run().catch((error) => {
  console.error("Erro ao inicializar banco", error);
  process.exit(1);
});
