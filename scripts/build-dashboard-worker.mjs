import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const wranglerOutput = path.join(root, ".build", "wrangler-dashboard");
const releaseOutput = path.join(root, "dist", "cloudflare-dashboard");
const mainBundle = path.join(wranglerOutput, "index.js");
const maxWorkerBytes = 64 * 1024 * 1024;

function fail(message) {
  console.error("[dashboard-build] " + message);
  process.exit(1);
}

function runNpm(args) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const result = spawnSync(command, args, {
    cwd: root,
    env: process.env,
    stdio: "inherit",
  });
  if (result.error) fail("Could not start npm: " + result.error.message);
  if (result.status !== 0) fail("Build command exited with status " + String(result.status ?? "unknown") + ".");
}

async function listFiles(directory, prefix = "") {
  const entries = await readdir(directory, { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    const relative = path.posix.join(prefix, entry.name);
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await listFiles(absolute, relative));
    else result.push({ relative, absolute });
  }
  return result;
}

await rm(wranglerOutput, { recursive: true, force: true });
await rm(releaseOutput, { recursive: true, force: true });
await mkdir(wranglerOutput, { recursive: true });
await mkdir(releaseOutput, { recursive: true });

console.log("[dashboard-build] Bundling with the repository's Wrangler configuration.");
runNpm([
  "exec",
  "--",
  "wrangler",
  "deploy",
  "--dry-run",
  "--outdir",
  path.relative(root, wranglerOutput),
  "--minify",
]);

const generatedFiles = await listFiles(wranglerOutput);
let bundlePath = mainBundle;
try {
  await stat(bundlePath);
} catch {
  const jsFiles = generatedFiles.filter(file => /\.(?:mjs|js)$/i.test(file.relative));
  if (jsFiles.length !== 1) {
    fail(
      "Expected Wrangler to emit one Worker entry point at " +
      path.relative(root, mainBundle) +
      ". Found: " +
      (jsFiles.map(file => file.relative).join(", ") || "(none)") +
      "."
    );
  }
  bundlePath = jsFiles[0].absolute;
}

let code = await readFile(bundlePath, "utf8");
if (code.trim().length < 1000) fail("Wrangler output is unexpectedly small; refusing to publish it.");

const sourceMapMatch = code.match(/\/\/# sourceMappingURL=([^\s]+)/);
let sourceMapOutput = null;
if (sourceMapMatch) {
  const sourceMapInput = path.resolve(path.dirname(bundlePath), sourceMapMatch[1]);
  try {
    await stat(sourceMapInput);
    sourceMapOutput = path.join(releaseOutput, "worker.js.map");
    await copyFile(sourceMapInput, sourceMapOutput);
    code = code.replace(sourceMapMatch[0], "//# sourceMappingURL=worker.js.map");
  } catch {
    // A missing source map must not leave the single-file release bundle pointing at a dead file.
    code = code.replace(sourceMapMatch[0], "");
  }
}

const releaseTag = process.env.GITHUB_REF_NAME || process.env.RELEASE_TAG || "local-build";
const sourceCommit = process.env.GITHUB_SHA || "unknown";
const header = [
  "/*",
  " * AntiLink Manager - Cloudflare Dashboard Worker bundle",
  " * Release: " + releaseTag,
  " * Source commit: " + sourceCommit,
  " * Build: Wrangler production bundle",
  " * Deploy: Cloudflare Dashboard > Workers & Pages > Worker > Edit code.",
  " * Configure the bindings listed in CLOUDFLARE-DASHBOARD-SETUP.md before enabling bot traffic.",
  " */",
  "",
].join("\n");

code = header + code.trimStart();
const workerOutput = path.join(releaseOutput, "worker.js");
await writeFile(workerOutput, code, "utf8");

const syntax = spawnSync(process.execPath, ["--check", workerOutput], {
  cwd: root,
  env: process.env,
  stdio: "inherit",
});
if (syntax.error) fail("Could not syntax-check worker.js: " + syntax.error.message);
if (syntax.status !== 0) fail("The generated worker.js did not pass Node's JavaScript syntax check.");

const workerStat = await stat(workerOutput);
if (workerStat.size > maxWorkerBytes) {
  fail("worker.js is " + workerStat.size + " bytes, above Cloudflare's 64 MiB uncompressed bundle limit.");
}

const schemaSource = path.join(root, "schema.sql");
const docsSource = path.join(root, "docs", "CLOUDFLARE-DASHBOARD-DEPLOYMENT.md");
await copyFile(schemaSource, path.join(releaseOutput, "schema.sql"));
await copyFile(docsSource, path.join(releaseOutput, "CLOUDFLARE-DASHBOARD-SETUP.md"));

const digest = createHash("sha256").update(await readFile(workerOutput)).digest("hex");
const buildInfo = {
  product: "AntiLink Manager",
  release: releaseTag,
  source_commit: sourceCommit,
  entrypoint: "src/index.js",
  bundler: "Wrangler",
  command: "wrangler deploy --dry-run --minify",
  worker_file: "worker.js",
  worker_bytes: workerStat.size,
  worker_sha256: digest,
  source_map: sourceMapOutput ? "worker.js.map" : null,
  compatibility_date: "2026-12-01",
  generated_at: new Date().toISOString(),
};
await writeFile(
  path.join(releaseOutput, "build-info.json"),
  JSON.stringify(buildInfo, null, 2) + "\n",
  "utf8"
);

console.log("[dashboard-build] Created " + path.relative(root, workerOutput) + " (" + workerStat.size + " bytes).");
console.log("[dashboard-build] SHA-256: " + digest);
if (sourceMapOutput) console.log("[dashboard-build] Source map attached as worker.js.map.");
console.log("[dashboard-build] No Cloudflare account credentials were used; no deployment was performed.");
