// Vercel runs this instead of `build`. Production deploys apply pending migrations first; a failed migration
// stops the build so the old version keeps serving. Preview and local builds never touch the database schema.
import { spawnSync } from "node:child_process";

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (process.env.VERCEL_ENV === "production") run("npx", ["prisma", "migrate", "deploy"]);
run("npx", ["next", "build"]);
