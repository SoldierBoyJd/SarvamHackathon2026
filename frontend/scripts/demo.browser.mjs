import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
const base = 'https://apnaa.test';
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true});
const page = await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
page.setDefaultTimeout(10000);
const errors = [], requests = [];
await page.addInitScript(()=>sessionStorage.setItem('apnaa:welcomed','yes'));
page.on('pageerror',e=>errors.push(e.message));
page.on('websocket',ws=>requests.push(ws.url()));
await page.route('**/*',route=>{
  const url = new URL(route.request().url()), path = url.pathname;
  if (url.origin !== base) return route.abort();
  if (path.startsWith('/api/')) {
    requests.push(path);
    return route.fulfill({status:401,json:{error:'unauthorized'}});
  }
  return route.fulfill({path:resolve('dist',route.request().isNavigationRequest()?'index.html':path.slice(1))});
});
const click = name=>page.getByRole('button',{name,exact:true}).click();
const visit = path=>page.goto(base+path);
async function choose(name) {
  await click('Explore as '+name);
  await page.waitForURL(base+'/');
  await page.locator('.salutation').filter({hasText:name}).waitFor();
}
async function snap(name) {
  if (process.env.SCREENSHOTS) await page.screenshot({path:resolve(process.env.SCREENSHOTS,name+'.png')});
}
try {
  await visit('/login');
  await page.getByRole('link',{name:'Explore demo'}).click();
  await page.waitForURL(base+'/demo');
  requests.length=0;
  await page.getByText('Meet the Kulkarnis').waitFor();
  await page.waitForTimeout(650);
  await snap('judge-picker');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await choose('Aarav');
  await click('Open menu');
  await page.getByRole('link',{name:/Switch demo profile/}).waitFor();
  await visit('/activities');
  await page.getByRole('tab',{name:'Ask a question'}).click();
  const prompt='Which snack shall we bring?';
  await page.getByLabel('Your question',{exact:true}).fill(prompt);
  await click('Share question');
  await page.getByRole('heading',{name:prompt}).waitFor();
  await visit('/conversations?thread=conv-aaji');
  await page.locator('#chat-composer').fill('Are you coming on Sunday?');
  await click('Send message');
  await page.getByText('Are you coming on Sunday?',{exact:true}).first().waitFor();
  await visit('/demo');
  await choose('Aaji');
  await visit('/activities');
  await page.getByPlaceholder('Share your answer with the family…').fill('Kanda poha');
  await click('Participate');
  await page.getByText('“Kanda poha”',{exact:true}).waitFor();
  await visit('/conversations?thread=conv-aaji');
  await page.getByText('Are you coming on Sunday?',{exact:true}).first().waitFor();
  await page.getByRole('heading',{name:'Aarav'}).waitFor();
  await click('Video call Aarav');
  await click('Translate');
  await page.getByText('Is everyone coming on Sunday?').waitFor();
  await click('Next line');
  await click('End call');
  await visit('/roots');
  await page.getByText(/6 people · 2 traditions/).waitFor();
  await click('Recipes');
  await page.getByText('Aaji’s kanda poha',{exact:true}).first().waitFor();
  await visit('/demo');
  await page.setViewportSize({width:1366,height:850});
  await page.waitForTimeout(650);
  await snap('judge-desktop');
  await choose('Diya');
  await visit('/activities');
  await page.getByText('“Kanda poha”',{exact:true}).waitFor();
  await visit('/together');
  await page.getByText('Sunday Tea & Recipe Swap',{exact:true}).first().waitFor();
  await visit('/memories');
  await click('Preserve a Memory');
  await visit('/ai-companion');
  await page.getByRole('heading',{name:/AI Companion/i}).first().waitFor();
  await visit('/calls');
  await click('Choose someone');
  await visit('/family');
  await page.getByText('Aarav',{exact:true}).first().waitFor();
  await visit('/demo');
  await click('Reset demo family');
  await click('Clear demo data');
  await page.getByText('The original demo family is ready.').waitFor();
  await choose('Aarav');
  await visit('/activities');
  await page.getByRole('tab',{name:'One Question, Many Generations'}).waitFor();
  assert.equal(await page.getByText(prompt).count(),0);
  assert.deepEqual(requests,[]);
  assert.deepEqual(errors,[]);
  console.log('Passed three demo profiles, shared answers and direct chat, sample rooms, reset and API isolation.');
} catch (error) {
  console.error(page.url(),await page.locator('body').innerText(),errors,requests);
  throw error;
} finally {await browser.close()}
