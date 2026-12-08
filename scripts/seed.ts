import fs from "node:fs";
import path from "node:path";
import { getPgPool, resetStoreForTests } from "../src/server/store";

async function main() {
  const pool = getPgPool();
  if (!pool) {
    resetStoreForTests();
    console.log("Embedded transactional store seeded successfully.");
    return;
  }
  const seedPath = path.join(process.cwd(), "db", "migrations", "002_seed.sql");
  const sql = fs.readFileSync(seedPath, "utf8");
  await pool.query(sql);
  console.log("PostgreSQL seed 002_seed.sql applied successfully.");
  await pool.end();
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
