import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
const server = spawn(process.execPath, ['index.js'], {
  cwd: new URL('../', import.meta.url),
  env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'],
});
const [address] = await once(server.stdout, 'data', {signal: AbortSignal.timeout(5000)});
const url = String(address).trim();
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
const key = 'qa-tasks-v1';
const results = [];
async function scenario(name, run) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto(url);
    results.push({name, actual:await run(page)});
  } finally { await context.close(); }
}
async function add(page, title) {
  await page.locator('#title').fill(title);
  await page.getByRole('button',{name:'Додати задачу',exact:true}).click();
}
try {
  await scenario('00001 — Невидима назва', async p=>{
    await add(p, '\u200b');
    return {rows:await p.locator('#tasks li').count(), title:await p.locator('#tasks li span').allTextContents()};
  });
  await scenario('00002 — Втрата клавіатурного фокуса', async p=>{
    await add(p,'A');
    await p.locator('#status').focus();
    await p.keyboard.press('Tab');
    await p.keyboard.press('Space');
    return {focus:await p.evaluate(()=>document.activeElement.tagName),checked:await p.locator('input[type=checkbox]').isChecked()};
  });
  await scenario('00003 — Втрата додавання з першої вкладки',async p=>{
    const other=await p.context().newPage(); await other.goto(url);
    await add(p,'A'); await add(other,'B');
    return await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  });
  await scenario('00004 — Параметр запиту головної сторінки',async p=> (await p.request.get(url+'/?source=bookmark')).status());
  await scenario('00005 — HEAD головної сторінки',async p=> (await p.request.head(url+'/')).status());
  await scenario('00006 — Пошкоджений JSON',async p=>{
    await p.evaluate(k=>localStorage.setItem(k,'{'),key); await p.reload();
    const observation={rows:await p.locator('#tasks li').count(),message:await p.locator('#message').innerText()};
    await add(p,'B');
    return {...observation,after:await p.evaluate(k=>localStorage.getItem(k),key)};
  });
  await scenario('00007 — Збережена порожня назва',async p=>{
    await p.evaluate(k=>localStorage.setItem(k,JSON.stringify([{id:'a',title:'',done:false}])),key); await p.reload();
    return {rows:await p.locator('#tasks li').count(),titles:await p.locator('#tasks li span').allTextContents()};
  });
  await scenario('00008 — Видалення повторних ID',async p=>{
    await p.evaluate(k=>localStorage.setItem(k,JSON.stringify([{id:'a',title:'A',done:false},{id:'a',title:'B',done:false}])),key);
    await p.reload(); await p.getByRole('button',{name:'Видалити: A',exact:true}).click();
    return {rows:await p.locator('#tasks li').count(),storage:await p.evaluate(k=>localStorage.getItem(k),key)};
  });
  await scenario('00009 — Відмова читання сховища',async p=>{
    await add(p,'A');
    await p.addInitScript(()=>{
      const get=Storage.prototype.getItem;
      Storage.prototype.getItem=function(k){if(k==='qa-tasks-v1')throw new DOMException('Denied','SecurityError'); return get.call(this,k);};
    });
    await p.reload();
    const message=await p.locator('#message').innerText();
    await add(p,'B');
    return {message,titles:await p.locator('#tasks li span').allTextContents(),storage:await p.evaluate(k=>localStorage[k],key)};
  });
  await scenario('00010 — Скидання фільтра',async p=>{
    await add(p,'A'); await p.locator('#status').selectOption('done'); await add(p,'B');
    return {filter:await p.locator('#status').inputValue(),rows:await p.locator('#tasks li').count()};
  });
  console.log(JSON.stringify(results,null,2));
} finally {await browser.close();server.kill();}
