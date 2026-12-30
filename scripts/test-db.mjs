// Runs the migrations and access tests against a throwaway local PostgreSQL cluster.
// Needs PostgreSQL binaries (initdb, pg_ctl, psql). Set PG_BIN if they are not on PATH.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(import.meta.url), "..", "..");
const exe = process.platform === "win32" ? ".exe" : "";
const candidates = [process.env.PG_BIN, "C:/Program Files/PostgreSQL/17/bin", "C:/Program Files/PostgreSQL/16/bin"];
const bin = candidates.find((dir) => dir && existsSync(join(dir, `initdb${exe}`)));
const pg = (name) => (bin ? join(bin, `${name}${exe}`) : name);

const data = mkdtempSync(join(tmpdir(), "devdesk-pg-"));
const port = String(55000 + Math.floor(Math.random() * 5000));
const env = { ...process.env, PGCLIENTENCODING: "UTF8" };

execFileSync(pg("initdb"), ["-D", data, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--no-locale"], { stdio: "ignore" });
// stdio must be ignored: the server inherits these handles and would otherwise keep them open.
execFileSync(pg("pg_ctl"), ["-D", data, "-o", `-p ${port} -c listen_addresses=127.0.0.1`, "-l", join(data, "server.log"), "-w", "start"], {
  stdio: "ignore",
});

let status = 1;
try {
  const migrations = readdirSync(join(root, "supabase/migrations")).filter((f) => f.endsWith(".sql")).sort();
  const files = [
    "supabase/tests/stub.sql",
    ...migrations.map((f) => `supabase/migrations/${f}`),
    "supabase/tests/access.test.sql",
  ];
  for (const file of files) {
    const run = spawnSync(
      pg("psql"),
      ["-h", "127.0.0.1", "-p", port, "-U", "postgres", "-d", "postgres", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-o",
        process.platform === "win32" ? "NUL" : "/dev/null", "-f", join(root, file)],
      { encoding: "utf8", env },
    );
    const output = (run.stderr ?? "").split("\n").filter(Boolean);
    const passed = output.filter((line) => line.includes("NOTICE:  ok - "));
    for (const line of passed) console.log(line.slice(line.indexOf("ok - ")));
    const problems = output.filter((line) => /ERROR|FAILED|FATAL/.test(line) && !line.includes("NOTICE:  ok - "));
    if (run.status !== 0) {
      console.error(`\n${file} failed:\n${problems.join("\n") || run.stderr}`);
      throw new Error("database tests failed");
    }
    console.log(`✓ ${file}${passed.length ? ` (${passed.length} checks)` : ""}`);
  }
  status = 0;
} catch (error) {
  console.error(error.message);
} finally {
  spawnSync(pg("pg_ctl"), ["-D", data, "-m", "immediate", "-w", "stop"], { stdio: "ignore" });
  rmSync(data, { recursive: true, force: true });
}
process.exit(status);
