// Starts the EXISTING production build against the disposable test DB only.
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
const repo = process.argv[2];
const env = { ...process.env };
for (const raw of readFileSync(repo + "/.env.test.local", "utf8").replace(/^﻿/, "").split(/\r?\n/)) {
  const m = raw.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (!m) continue;
  env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
if (env.SEBENZA_TEST_DB !== "1" || !/localhost:54329\/sebenza_test/.test(env.DATABASE_URL ?? "")) {
  console.error("REFUSING: not the test database"); process.exit(1);
}
Object.assign(env, { NODE_ENV: "production", DATABASE_DRIVER: "postgres-js", SEBENZA_DATA_PROVIDER: "db",
  BETTER_AUTH_URL: "http://localhost:3100", EMAIL_TRANSPORT: "console", EMAIL_TRANSPORT_STRICT: "false", SEBENZA_E2E_HTTP: "1" });
console.log("test DB confirmed; starting on :3100");
spawn("npx", ["next", "start", "-p", "3100"], { cwd: repo, stdio: "inherit", env, shell: true });
