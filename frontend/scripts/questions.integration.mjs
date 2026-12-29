// Invoked by backend/tests/test_call_browser.py with disposable local accounts.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

let input = '';
for await (const chunk of process.stdin) input += chunk;
const {origin, users} = JSON.parse(input);
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true});
const errors = [];
async function open(user, path) {
  const page = await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844},hasTouch:true});
  page.setDefaultTimeout(12000);
  page.on('pageerror',error => errors.push(error.message));
  page.on('response',r => {
    if (r.status() >= 400) console.error(r.status(),new URL(r.url()).pathname);
  });
  await page.context().addCookies([{name:'apnaa-test',value:user.cookie,url:origin+'/',httpOnly:true}]);
  await page.addInitScript(base => {
    if (location.origin === base) sessionStorage.setItem('apnaa:welcomed','yes');
  },origin);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/') || route.request().isNavigationRequest()) return route.continue();
    return route.fulfill({path:resolve('dist',url.pathname.includes('.') ? url.pathname.slice(1) : 'index.html')});
  });
  await page.goto(origin + path);
  return page;
}
const button = (page,name) => page.getByRole('button',{name,exact:true});
const question = (page,name) => page.getByRole('heading',{name,exact:true}).waitFor();
async function ask(page,prompt) {
  await page.getByRole('tab',{name:'Ask a question'}).click();
  await page.getByLabel('Your question',{exact:true}).fill(prompt);
  await button(page,'Share question').click();
  await question(page,prompt);
}
try {
  const writer = await open(users[0],'/activities');
  await ask(writer,'Where shall we meet?');
  // No other device is available to wrap the key until the writer returns.
  await writer.goto('about:blank');
  const reader = await open(users[1],'/');
  await button(reader,'Retry sync').waitFor();
  assert.equal(await button(reader,'Write').count(),0);
  await writer.goto(origin + '/activities');
  await question(reader,'Where shall we meet?');
  assert.equal(await button(reader,'Edit question').count(),0);
  await ask(writer,'What shall we bring?');
  await question(reader,'What shall we bring?');
  await button(reader,'Write').click();
  await reader.getByLabel('Your answer',{exact:true}).fill('Mangoes');
  await button(reader,'Share').click();
  await writer.getByText('“Mangoes”',{exact:true}).waitFor();
  await button(writer,'Edit question').click();
  await writer.getByRole('textbox',{name:'Edit question'}).fill('What should we pack?');
  await button(writer,'Save changes').click();
  await question(reader,'What should we pack?');
  await reader.getByText('Mangoes',{exact:true}).waitFor();
  await reader.reload();
  await question(reader,'What should we pack?');
  await button(writer,'Delete question').click();
  await button(writer,'Confirm deletion').click();
  await question(reader,'Where shall we meet?');
  await button(writer,'Delete question').click();
  await button(writer,'Confirm deletion').click();
  await question(reader,'What would you like to ask your family?');
  assert.equal(await button(reader,'Write').count(),0);
  await reader.goto(origin + '/family');
  await reader.waitForFunction(() => document.querySelectorAll('[aria-label="Online"]').length === 3);
  await writer.close();
  await reader.waitForFunction(() => document.querySelectorAll('[aria-label="Away"]').length > 0);
  assert.deepEqual(errors,[]);
  console.log('Two isolated accounts passed key delivery, latest question, replies, edit, reload, deletion and presence.');
} catch (e) {
  for (const ctx of browser.contexts()) for (const page of ctx.pages()) {
    console.log(await page.locator('body').innerText(),errors);
  }
  throw e;
} finally { await browser.close(); }
