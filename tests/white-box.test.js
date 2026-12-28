import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateTitle } from '../src/tasks.js';

test('WB-01 Гілка відмови для порожньої назви після trim', () => {
  assert.deepEqual(validateTitle(' \t\n '), { error: 'Введіть назву задачі.' });
});

test('WB-02 Гранична пара 60 і 61 кодова точка', () => {
  const title = '📚'.repeat(60);
  assert.deepEqual(validateTitle(`  ${title}  `), { title });
  assert.deepEqual(validateTitle('📚'.repeat(61)), {
    error: 'Назва має містити щонайбільше 60 символів.',
  });
});

test('WB-03 Відмова для візуально порожньої назви з U+200B', () => {
  const zeroWidthSpace = '\u200B';
  assert.deepEqual(validateTitle(zeroWidthSpace), { error: 'Введіть назву задачі.' });
});
