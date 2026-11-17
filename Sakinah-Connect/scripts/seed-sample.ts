import "dotenv/config";
import { pool, closePool, one } from "../src/lib/server/db";
import { rowToActor } from "../src/lib/server/auth";
import { loadSampleData, sampleStatus } from "../src/lib/server/services/sample";

(async () => {
  const owner = await one(pool(), `select * from members where role='super_admin' and state='active' order by created_at limit 1`);
  const actor = rowToActor(owner);
  const status = await sampleStatus(actor);
  if (status.loaded) {
    console.log("Sample data already loaded.");
  } else {
    await loadSampleData(actor);
    console.log("Sample workspace data loaded.");
  }
  await closePool();
})().catch(async (e) => {
  console.error(e);
  await closePool();
  process.exit(1);
});