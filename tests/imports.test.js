import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

// Regression: index.js called safeJson() without importing it. The ReferenceError was
// swallowed by try/catch blocks, so every group's saved settings silently loaded as {}.
for (const file of readdirSync(new URL("../src/", import.meta.url)).filter(name => name.endsWith(".js"))) {
  const source = readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
  if (!/\bsafeJson\(/.test(source) || file === "config.js") continue;
  assert.match(
    source,
    /import\s*\{[^}]*\bsafeJson\b[^}]*\}\s*from\s*"\.\/config\.js"/,
    file + " uses safeJson() but does not import it from ./config.js"
  );
}
console.log("import regression test passed");
