// Launch the packaged app (or the local build with --local) with --smoke and
// pass its exit code through. The app checks its window, preload bridge,
// skills catalog, and that the bundled Claude Code binary runs.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../../dist/", import.meta.url));
// electron-builder names the app after productName, and the Linux binary after the package name.
const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
const product = pkg.productName ?? pkg.name;
const candidates = [];
for (const dir of existsSync(dist) ? readdirSync(dist) : []) {
  if (process.platform === "darwin" && dir.startsWith("mac")) candidates.push(join(dist, dir, `${product}.app`, "Contents", "MacOS", product));
  if (process.platform === "win32" && dir.startsWith("win") && dir.endsWith("unpacked")) candidates.push(join(dist, dir, `${product}.exe`));
  if (process.platform === "linux" && dir.startsWith("linux") && dir.endsWith("unpacked")) candidates.push(join(dist, dir, pkg.name));
}
// An explicit binary lets a local verification target the package it just built.
const local = process.argv[2] === "--local";
const bin = local ? createRequire(import.meta.url)("electron") : process.argv[2] ?? candidates.find((c) => existsSync(c));
if (!bin || !existsSync(bin)) {
  console.error(`no packaged app found under ${dist}`);
  process.exit(1);
}
const extra = process.argv.slice(3);
const profile = extra.some((arg) => arg === "--user-data-dir" || arg.startsWith("--user-data-dir=")) ? null : mkdtempSync(join(tmpdir(), "cubiq-smoke-profile-"));
try {
  const args = [...(local ? ["."] : []), "--smoke", ...(profile ? [`--user-data-dir=${profile}`] : []), ...(!local && process.platform === "linux" ? ["--no-sandbox"] : []), ...extra];
  console.log(`running ${bin} ${args.join(" ")}`);
  const res = spawnSync(bin, args, { stdio: "inherit", timeout: 120_000, killSignal: "SIGKILL" });
  if (res.error) console.error(res.error.message);
  process.exitCode = res.status ?? 1;
} finally {
  if (profile) rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
