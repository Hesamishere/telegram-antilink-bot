import assert from "node:assert/strict";
import { createFruitCaptcha } from "../src/fruit-captcha.js";

for (let i = 0; i < 250; i++) {
  const challenge = createFruitCaptcha();
  assert.ok(challenge.target);
  assert.equal(challenge.choices.length, 3);
  assert.equal(new Set(challenge.choices.map(fruit => fruit.key)).size, 3);
  assert.ok(challenge.choices.some(fruit => fruit.key === challenge.answer && fruit.emoji === challenge.target));
  assert.ok(challenge.choices.every(fruit => fruit.key && fruit.emoji));
}

console.log("fruit captcha challenge tests passed");
