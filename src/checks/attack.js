/** Finds attack text. Each pattern exists only once, because compiling it costs more CPU than many searches. */
import { ATTACK_TEXT } from '../config/attack-text.js';
import { createTester } from '../engine/matcher.js';

export const ATTACKS = Object.entries(ATTACK_TEXT).map(([name, patterns]) => ({
  name,
  isMatch: createTester(patterns),
}));

export function isAttack(text) {
  return ATTACKS.some(({ isMatch }) => isMatch(text));
}
