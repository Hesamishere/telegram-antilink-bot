import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

const muteAliases = source.match(/mute:\s*\[([^\]]*)\]/)?.[1] || "";
const banAliases = source.match(/ban:\s*\[([^\]]*)\]/)?.[1] || "";
assert.doesNotMatch(muteAliases, /["']m["']/u, "single-letter mute alias must not parse ordinary replies as commands");
assert.doesNotMatch(banAliases, /["']b["']/u, "single-letter ban alias must not parse ordinary replies as commands");

assert.match(source, /const clearMutes = fallback\.match\([\s\S]*?if \(target\) return \{ name: "unmute"/u, "حذف سکوت with a target must route to unmute");
assert.match(source, /return \{ name: "clearmutes", args: "", token: "حذف_سکوت" \}/u, "حذف سکوت without a target must clear the mute list");

const requireAdmin = source.match(/async function requireAdmin\(env, msg\) \{[\s\S]*?\n\}/u)?.[0] || "";
assert.match(requireAdmin, /return await adminOnly\(env, msg\)/u);
assert.doesNotMatch(requireAdmin, /\bsend\s*\(/u, "unauthorized admin commands must be silent");

assert.match(source, /case "setbotadmin":[\s\S]*?if \(!msg\.from \|\| !isSuperuser\(msg\.from\.id\)\) return;/u);
assert.match(source, /case "size": \{\s*if\(!msg\.from \|\| !isSuperuser\(msg\.from\.id\)\) return;/u);
assert.match(source, /if\(privateCommand && \["dump","size"\]\.includes\(privateCommand\.name\)\) \{\s*if\(!isSuperuser\(msg\.from\.id\)\) return;/u);
assert.match(source, /if \(cmd && \["groups","groupinfo"\]\.includes\(cmd\.name\)\) \{\s*if \(!isSuperuser\(msg\.from\.id\)\) return;/u);

assert.match(source, /if\(data\.startsWith\("usr:"\)\)[\s\S]*?panelOwner[\s\S]*?owner_id/u);
assert.match(source, /case "user":[\s\S]*?INSERT OR REPLACE INTO panel_owners/u);
console.log("admin command and panel ownership safety tests passed");
