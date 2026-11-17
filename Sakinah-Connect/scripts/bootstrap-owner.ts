import "dotenv/config";
import { bootstrapOwner } from "../src/lib/server/bootstrap";
import { migrate, closePool } from "../src/lib/server/db";

// Trusted server binding for the protected Owner.
//   OWNER_NAME / OWNER_EMAIL / OWNER_PASSWORD come from the server environment.
//   Pass --reset-password to recover the Owner's access (Engineers can never do this).
(async () => {
  const { OWNER_NAME, OWNER_EMAIL, OWNER_PASSWORD } = process.env;
  if (!OWNER_NAME || !OWNER_EMAIL || !OWNER_PASSWORD) {
    console.error("Set OWNER_NAME, OWNER_EMAIL and OWNER_PASSWORD in the environment first.");
    process.exit(1);
  }
  await migrate();
  const r = await bootstrapOwner({ name: OWNER_NAME, email: OWNER_EMAIL, password: OWNER_PASSWORD, resetPassword: process.argv.includes("--reset-password") });
  console.log(r.created ? `Workspace and Owner created (${OWNER_EMAIL}).` : (r as any).reset ? "Owner password reset. All Owner sessions were revoked." : "An Owner already exists; nothing changed. Use --reset-password to reset the Owner's password.");
  await closePool();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
