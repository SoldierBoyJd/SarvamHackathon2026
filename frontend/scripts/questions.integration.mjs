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
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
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
  await writer.getByRole('tab',{name:'Ask a question'}).waitFor();
  // Fixture from a previous client. Its local key stays on the writer's device.
  await writer.evaluate(async () => {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
    localStorage.setItem('apnaa:e2ee:aes256',b64(bytes));
    const key = await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt']);
    async function post(path,data,fields={}) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(JSON.stringify(data)));
      const ciphertext = btoa(JSON.stringify({v:1,iv:b64(iv),ct:b64(ct)}));
      const res = await fetch('/api/v1/'+path,{method:'POST',
        headers:{'X-Apnaa':'1','Content-Type':'application/json'},
        body:JSON.stringify({...fields,protocol:'mls10',ciphertext})});
      if (!res.ok) throw Error(String(res.status));
      return res.json();
    }
    const family = JSON.parse(localStorage.getItem('apnaa:offline-questions')).family;
    const entry = await post('families/'+family+'/activities',
      {title:'Where shall we meet?',prompt:'Where shall we meet?'},{kind:'daily_question',day:'2026-01-01'});
    await post('activities/'+entry.id+'/responses',{name:'Anita',text:'By the lake'});
  });
  await writer.reload();
  await question(writer,'Where shall we meet?');
  // No other device is available to wrap the key until the writer returns.
  await writer.goto('about:blank');
  const reader = await open(users[1],'/');
  await button(reader,'Retry sync').waitFor();
  assert.equal(await button(reader,'Write').count(),0);
  await writer.goto(origin + '/activities');
  await writer.getByText(/Recover older questions and answers/).click();
  await writer.getByLabel('Select all my readable text').check();
  await button(writer,'Recover selected text').click();
  await writer.locator('summary').filter({hasText:/Recover older/}).waitFor({state:'detached'});
  await question(reader,'Where shall we meet?');
  await reader.goto(origin + '/activities');
  await reader.getByText('“By the lake”',{exact:true}).waitFor();
  assert.equal(await button(reader,'Edit question').count(),0);
  // A registered reader can receive the next question with no overlap.
  await reader.goto('about:blank');
  await ask(writer,'What shall we bring?');
  await writer.goto('about:blank');
  const fresh = await open(users[1],'/');
  await question(fresh,'What shall we bring?');
  await fresh.goto(origin + '/activities');
  await fresh.getByRole('tab',{name:/Where shall we meet/}).click();
  await fresh.getByText('“By the lake”',{exact:true}).waitFor();
  await fresh.context().close();
  await reader.goto(origin + '/');
  await question(reader,'What shall we bring?');
  await writer.goto(origin + '/activities');
  await question(writer,'What shall we bring?');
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
  await reader.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await reader.context().setOffline(true);
  await reader.reload();
  await question(reader,'Family questions');
  await question(reader,'What should we pack?');
  await reader.getByText('Mangoes',{exact:true}).waitFor();
  await reader.context().setOffline(false);
  await reader.waitForURL(origin + '/activities');
  await question(reader,'What should we pack?');
  await button(writer,'Delete question').click();
  await button(writer,'Confirm deletion').click();
  await question(reader,'Where shall we meet?');
  await button(writer,'Delete question').click();
  await button(writer,'Confirm deletion').click();
  await question(reader,'What would you like to ask your family?');
  assert.equal(await button(reader,'Write').count(),0);
  await reader.context().setOffline(true);
  await reader.reload();
  await reader.getByText('No family questions were saved at the last sync.',{exact:true}).waitFor();
  assert.equal(await reader.getByText('Mangoes',{exact:true}).count(),0);
  await reader.context().setOffline(false);
  await question(reader,'What would you like to ask your family?');
  await reader.goto(origin + '/family');
  await reader.waitForFunction(() => document.querySelectorAll('[aria-label="Online"]').length === 3);
  await writer.close();
  await reader.waitForFunction(() => document.querySelectorAll('[aria-label="Away"]').length > 0);
  await reader.context().close();
  assert.deepEqual(errors,[]);
  console.log('Two isolated accounts passed key delivery, replies, edit, offline reload, deletion and presence.');
} catch (e) {
  for (const ctx of browser.contexts()) for (const page of ctx.pages()) {
    console.log(await page.locator('body').innerText(),errors);
  }
  throw e;
} finally { await browser.close(); }
