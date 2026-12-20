import assert from "node:assert/strict";
import { isSuperuser, safeJson } from "../src/config.js";

// Keep the pre-existing production owner authorized without a new Worker variable.
assert.equal(isSuperuser("6560363545", {}), true);
assert.equal(isSuperuser("111111111", {}), false);

// A non-empty deployment-specific value replaces the built-in fallback.
assert.equal(isSuperuser("123456789", { SUPERUSER_IDS: "123456789, 987654321" }), true);
assert.equal(isSuperuser("987654321", { SUPERUSER_IDS: "123456789, 987654321" }), true);
assert.equal(isSuperuser("111111111", { SUPERUSER_IDS: "123456789" }), false);
assert.equal(isSuperuser("6560363545", { SUPERUSER_IDS: "123456789" }), false);
assert.equal(isSuperuser(null, { SUPERUSER_IDS: "123456789" }), false);

// Preserve the original fallback behavior for an unset or empty variable.
assert.equal(isSuperuser("6560363545", { SUPERUSER_IDS: " , " }), true);

assert.deepEqual(safeJson('{"ok":true}', {}), { ok: true });
assert.deepEqual(safeJson("{invalid", { fallback: true }), { fallback: true });

console.log("configuration and superuser tests passed");
