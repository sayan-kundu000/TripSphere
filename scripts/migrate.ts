import fs from "node:fs";
import path from "node:path";
import { getPgPool } from "../src/server/store";

async function main() {
  const pool = getPgPool();
  if (!pool) {
    console.log("No DATABASE_URL set; embedded transactional store initializes automatically.");
    return;
  }
  const migrationPath = path.join(process.cwd(), "db", "migrations", "001_schema.sql");
  const sql = fs.readFileSync(migrationPath, "utf8");
  await pool.query(sql);
  console.log("PostgreSQL migration 001_schema.sql applied successfully.");
  await pool.end();
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
