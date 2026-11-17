import "dotenv/config";
import { migrate, closePool } from "../src/lib/server/db";

(async () => {
  const applied = await migrate();
  console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Database is up to date.");
  await closePool();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
