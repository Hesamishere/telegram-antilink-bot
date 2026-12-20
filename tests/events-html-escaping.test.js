import assert from "node:assert/strict";
import { escapeEventHtml } from "../src/events.js";

assert.equal(
  escapeEventHtml('<b>event</b> & "special"'),
  '&lt;b&gt;event&lt;/b&gt; &amp; &quot;special&quot;'
);
assert.equal(escapeEventHtml("نوروز ۱۴۰۶"), "نوروز ۱۴۰۶");

console.log("countdown HTML escaping tests passed");
