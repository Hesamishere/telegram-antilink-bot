import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("bootstrap schema includes runtime queue claim and retry columns", async () => {
  const schema = await readFile(new URL("../schema.sql", import.meta.url), "utf8");
  assert.match(schema, /CREATE TABLE IF NOT EXISTS scheduled_messages[\s\S]*?claimed_at INTEGER/i);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS auto_delete_messages[\s\S]*?attempts INTEGER NOT NULL DEFAULT 0[\s\S]*?claimed_at INTEGER/i);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS panel_owners[\s\S]*?owner_id TEXT NOT NULL/i);
});