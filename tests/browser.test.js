import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';

const storageKey = 'qa-tasks-v1';
const evidenceDirectory = process.env.TEST_EVIDENCE_DIR;
let server;
let browser;
let url;

before(async () => {
  server = spawn(process.execPath, ['index.js'], {
    env: { ...process.env, PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const [address] = await once(server.stdout, 'data', { signal: AbortSignal.timeout(5000) });
  url = address.toString().trim();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  if (evidenceDirectory) await mkdir(evidenceDirectory, { recursive: true });
});

after(async () => {
  try {
    await browser?.close();
  } finally {
    server?.kill();
  }
});

function browserTest(name, run) {
  test(name, { timeout: 15000 }, async () => {
    const context = await browser.newContext({ viewport: { width: 920, height: 620 } });
    try {
      context.setDefaultTimeout(5000);
      const page = await context.newPage();
      await page.goto(url);
      await run(page);
    } finally {
      await context.close();
    }
  });
}

async function addTask(page, title) {
  await page.getByRole('textbox', { name: 'Назва задачі' }).fill(title);
  await page.getByRole('button', { name: 'Додати задачу' }).click();
}

function taskList(page) {
  return page.getByRole('list', { name: 'Задачі за статусом' });
}

function taskCheckbox(page, title) {
  return page.getByRole('checkbox', { name: title, exact: true });
}

async function evidence(page, filename) {
  if (evidenceDirectory) await page.screenshot({ path: join(evidenceDirectory, filename) });
}

function storedTasks(page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
}

browserTest('BB-01 Додавання коректної назви', async page => {
  await addTask(page, '  Підготувати тест-кейси  ');
  assert.deepEqual(await taskList(page).getByRole('listitem').allTextContents(), [
    'Підготувати тест-кейсиВидалити',
  ]);
  assert.equal(await taskCheckbox(page, 'Підготувати тест-кейси').isChecked(), false);
});

browserTest('BB-05 Зміна статусу та фільтрація задач', async page => {
  await addTask(page, 'Перевірити межі');
  await addTask(page, 'Описати результати');
  await taskCheckbox(page, 'Перевірити межі').check();
  const filter = page.getByRole('combobox', { name: 'Статус' });
  await filter.selectOption('active');
  assert.equal(await taskCheckbox(page, 'Описати результати').count(), 1);
  assert.equal(await taskCheckbox(page, 'Перевірити межі').count(), 0);
  await filter.selectOption('done');
  assert.equal(await taskCheckbox(page, 'Описати результати').count(), 0);
  assert.equal(await taskCheckbox(page, 'Перевірити межі').isChecked(), true);
  await filter.selectOption('all');
  assert.equal(await taskList(page).getByRole('listitem').count(), 2);
  await evidence(page, 'BB-05.png');
});

browserTest('BB-06 Видалення однієї задачі з двох', async page => {
  await addTask(page, 'Залишити');
  await addTask(page, 'Прибрати');
  await page.getByRole('button', { name: 'Видалити: Прибрати' }).click();
  assert.equal(await taskCheckbox(page, 'Прибрати').count(), 0);
  assert.equal(await taskCheckbox(page, 'Залишити').count(), 1);
});

browserTest('BB-07 Повторне перемикання прапорця клавішею Space', async page => {
  await addTask(page, 'Керування клавіатурою');
  const checkbox = taskCheckbox(page, 'Керування клавіатурою');
  await page.getByRole('combobox', { name: 'Статус' }).focus();
  await page.keyboard.press('Tab');
  assert.equal(await checkbox.evaluate(element => element.matches(':focus')), true);

  await page.keyboard.press('Space');
  assert.equal(await checkbox.isChecked(), true);
  const focusRetained = await checkbox.evaluate(element => element.matches(':focus'));
  await page.keyboard.press('Space');

  assert.deepEqual({ focusRetained, checkedAfterSecondPress: await checkbox.isChecked() }, {
    focusRetained: true,
    checkedAfterSecondPress: false,
  });
});

browserTest('GB-01 Збереження назви та статусу після перезавантаження', async page => {
  await addTask(page, 'Перевірити збереження');
  await taskCheckbox(page, 'Перевірити збереження').check();
  const saved = await storedTasks(page);
  assert.equal(saved.length, 1);
  assert.equal(typeof saved[0].id, 'string');
  assert.equal(saved[0].title, 'Перевірити збереження');
  assert.equal(saved[0].done, true);
  await page.reload();
  assert.equal(await taskCheckbox(page, 'Перевірити збереження').isChecked(), true);
  assert.deepEqual(await storedTasks(page), saved);
});

browserTest('GB-04 Відмова сховища через перевищення квоти', async page => {
  await addTask(page, 'Наявна задача');
  const previous = await storedTasks(page);
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.name));
  await page.evaluate(key => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (this === localStorage && name === key) {
        throw new DOMException('Storage quota exceeded in test', 'QuotaExceededError');
      }
      return original.call(this, name, value);
    };
  }, storageKey);

  await addTask(page, 'Незбережена задача');
  assert.deepEqual(await storedTasks(page), previous);
  assert.equal(await taskCheckbox(page, 'Незбережена задача').count(), 0);
  assert.equal(await page.getByRole('textbox', { name: 'Назва задачі' }).inputValue(), 'Незбережена задача');
  const observation = {
    message: await page.locator('#message').textContent(),
    pageErrors,
  };
  await evidence(page, 'GB-04.png');
  assert.deepEqual(observation, {
    message: 'Не вдалося зберегти зміни. Перевірте доступність сховища браузера.',
    pageErrors: [],
  });
});

browserTest('GB-05 Збереження задач, доданих у двох вкладках', async firstTab => {
  const secondTab = await firstTab.context().newPage();
  await secondTab.goto(url);
  await addTask(firstTab, 'Задача з першої вкладки');
  assert.deepEqual((await storedTasks(firstTab)).map(task => task.title), [
    'Задача з першої вкладки',
  ]);

  await addTask(secondTab, 'Задача з другої вкладки');
  await firstTab.reload();
  assert.equal(await taskCheckbox(firstTab, 'Задача з другої вкладки').isVisible(), true);
  assert.deepEqual((await storedTasks(firstTab)).map(task => task.title).sort(), [
    'Задача з другої вкладки',
    'Задача з першої вкладки',
  ]);
});
