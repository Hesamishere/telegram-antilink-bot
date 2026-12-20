import assert from "node:assert/strict";
import { isSuperuser, safeJson } from "../src/config.js";

// No built-in Owner/Sudo identity is trusted when the deployment setting is absent.
assert.equal(isSuperuser("123456789", undefined), false);
assert.equal(isSuperuser("123456789", {}), false);
assert.equal(isSuperuser("123456789", null), false);

// Empty or whitespace-only configuration must not grant global privileges.
assert.equal(isSuperuser("123456789", { SUPERUSER_IDS: "" }), false);
assert.equal(isSuperuser("123456789", { SUPERUSER_IDS: " , " }), false);

// Explicitly configured IDs are trimmed, comma-separated, and matched exactly.
assert.equal(isSuperuser("123456789", { SUPERUSER_IDS: "123456789, 987654321" }), true);
assert.equal(isSuperuser(987654321, { SUPERUSER_IDS: "123456789, 987654321" }), true);
assert.equal(isSuperuser("111111111", { SUPERUSER_IDS: "123456789, 987654321" }), false);
assert.equal(isSuperuser("12345678", { SUPERUSER_IDS: "123456789" }), false);
assert.equal(isSuperuser(null, { SUPERUSER_IDS: "123456789" }), false);

assert.deepEqual(safeJson('{"ok":true}', {}), { ok: true });
assert.deepEqual(safeJson("{invalid", { fallback: true }), { fallback: true });

console.log("configuration and superuser tests passed");
