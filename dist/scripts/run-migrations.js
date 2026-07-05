import "dotenv/config";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Pool } from "pg";
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
    throw new Error("DATABASE_URL nao definido. Configure no .env antes de rodar db:migrate.");
}
const pool = new Pool({
    connectionString: databaseUrl
});
async function run() {
    const migrationsDir = join(process.cwd(), "migrations");
    const files = (await readdir(migrationsDir))
        .filter((file) => file.endsWith(".sql"))
        .sort((a, b) => a.localeCompare(b));
    if (files.length === 0) {
        console.log("Nenhuma migration SQL encontrada.");
        return;
    }
    for (const file of files) {
        const fullPath = join(migrationsDir, file);
        const sql = await readFile(fullPath, "utf8");
        await pool.query(sql);
        console.log(`Migration aplicada: ${file}`);
    }
}
run()
    .then(async () => {
    await pool.end();
    process.exit(0);
})
    .catch(async (error) => {
    console.error("Erro ao executar migrations", error);
    await pool.end();
    process.exit(1);
});
