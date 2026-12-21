const FRUITS = [
  { key: "apple", emoji: "🍎", label: "سیب" },
  { key: "banana", emoji: "🍌", label: "موز" },
  { key: "grapes", emoji: "🍇", label: "انگور" },
  { key: "strawberry", emoji: "🍓", label: "توت‌فرنگی" },
  { key: "lemon", emoji: "🍋", label: "لیمو" },
  { key: "watermelon", emoji: "🍉", label: "هندوانه" },
  { key: "pear", emoji: "🍐", label: "گلابی" },
  { key: "peach", emoji: "🍑", label: "هلو" }
];

function randomIndex(max) {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return bytes[0] % max;
}

export function createFruitCaptcha() {
  const target = FRUITS[randomIndex(FRUITS.length)];
  const distractors = FRUITS.filter(fruit => fruit.key !== target.key);
  const choices = [target];
  while (choices.length < 3) {
    const index = randomIndex(distractors.length);
    choices.push(distractors.splice(index, 1)[0]);
  }
  for (let i = choices.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return { target: target.emoji, answer: target.key, choices };
}
