import assert from "node:assert/strict";
import { isSuperuser, safeJson } from "../src/config.js";

assert.equal(isSuperuser("111111111", {}), false, "Sudo access must not be granted implicitly");
assert.equal(isSuperuser("123456789", { SUPERUSER_IDS: "123456789, 987654321" }), true);
assert.equal(isSuperuser("987654321", { SUPERUSER_IDS: "123456789, 987654321" }), true);
assert.equal(isSuperuser("111111111", { SUPERUSER_IDS: "123456789" }), false);
assert.equal(isSuperuser(null, { SUPERUSER_IDS: "123456789" }), false);
assert.equal(isSuperuser("123456789", { SUPERUSER_IDS: " , " }), false);
assert.deepEqual(safeJson('{"ok":true}', {}), { ok: true });
assert.deepEqual(safeJson("{invalid", { fallback: true }), { fallback: true });

console.log("configuration and superuser tests passed");
