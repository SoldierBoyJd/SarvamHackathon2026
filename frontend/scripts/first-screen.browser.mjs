// Run against a production build with sign-in configured. All requests stay local.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { rootsFlow } from './roots-flow.mjs';

const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH, headless:true,
  args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const page = await browser.newPage({viewport:{width:1366,height:768}, serviceWorkers:'block'});
page.setDefaultTimeout(8000);
const base = 'https://apnaa.test';
const requests = [];
const errors = [];
const user = {id:'me',name:'Nisha',device_id:'device'};
const family = {id:'home',name:'Our family'};
let role = 'guest';
page.on('pageerror', e => errors.push(e.message));
const button = name => page.getByRole('button',{name,exact:true});
const visit = path => page.goto(base + path);
async function checkView(name, target) {
  await target.waitFor({state:'visible'});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(650);
  const box = await target.boundingBox();
  if (process.env.SCREENSHOTS) {
    await page.screenshot({path:resolve(process.env.SCREENSHOTS, name + '.png')});
  }
  assert(box && box.y >= 0 && box.y + box.height <= page.viewportSize().height, name + ' below fold ' + JSON.stringify(box));
  assert(await target.evaluate(el => {
    const controls = el.matches('nav') ? [...el.children] : [el];
    return controls.every(control => {
      const r = control.getBoundingClientRect();
      return control.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2));
    });
  }), name + ' has an obscured button');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflows');
}
try {
  await page.routeWebSocket('**/*', () => {});
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base) return route.abort();
    const path = url.pathname;
    requests.push(path);
    if (!path.startsWith('/api/v1/')) {
      const asset = /^\/(assets|images)\//.test(path) || /\.(png|webmanifest)$/.test(path);
      return route.fulfill({path:resolve('dist', asset ? path.slice(1) : 'index.html')});
    }
    const send = json => route.fulfill({json});
    if (path.endsWith('/auth/me')) return role === 'guest'
      ? route.fulfill({status:401,json:{error:'unauthorized'}}) : send({...user,families:[family]});
    if (path.endsWith('/families')) return send([family]);
    if (path.endsWith('/sharing/homes/home/manage')) return send({links:[],requests:[],direct:[]});
    if (path.endsWith('/members')) return send([{...user,role},{id:'a',name:'Aaji',role:'member'}]);
    if (path.endsWith('/devices/current')) return send({id:'device',user_id:user.id});
    if (path.endsWith('/key-exchange')) return send({boxes:[],devices:[],existing:[]});
    if (path.endsWith('/encryption-key')) return send(true);
    return send([]);
  });
  await visit('/login');
  const enter = page.locator('#welcome button');
  await checkView('welcome-art',enter);
  await page.setViewportSize({width:390,height:844});
  await checkView('welcome-art-phone',enter);
  await enter.click();
  await page.setViewportSize({width:1366,height:768});
  await checkView('welcome',button('Next preview'));
  assert(!requests.some(path => /\/(Rooms|vendor-storage)-/.test(path)));
  assert.equal(requests.filter(path => path.startsWith('/images/') && !path.includes('apnaa-welcome')).length,1);
  for (const label of ['Family album','Video calls','Family calendar','Daily question']) {
    await button('Next preview').click();
    await page.locator('.auth-tour small').filter({hasText:label}).waitFor();
  }
  await page.setViewportSize({width:390,height:844});
  await button('Previous preview').click();
  await checkView('tour-phone',button('Sign in'));
  assert.equal(requests.filter(path => path.startsWith('/api/')).length,1);
  role = 'owner';
  requests.length = 0;
  await visit('/');
  const shortcuts = page.getByRole('navigation',{name:'Family shortcuts'});
  await checkView('home-phone',shortcuts);
  assert.equal(await page.locator('#welcome').count(),0);
  await page.evaluate(() => { for (let i=0; i<5; i++) window.dispatchEvent(new Event('focus')); });
  await page.waitForTimeout(200);
  assert(!requests.some(path => path.endsWith('/devices/current') || path.includes('apnaa-welcome')));
  assert.equal(requests.filter(path => path.endsWith('/auth/me')).length,1);
  assert.equal(requests.filter(path => path.endsWith('/families')).length,0);
  assert(!requests.some(path => /\/(conversations|events|memories)$/.test(path)));
  const rootsShortcut = page.getByRole('link',{name:'Our Roots',exact:true});
  const verifyArtwork = async () => {
    const art = page.locator('.room-art').last();
    await art.locator(':scope > img').evaluate(img => img.decode());
    const bounds = await art.evaluate(el => {
      const image = el.querySelector('img').getBoundingClientRect();
      const objects = el.querySelector('.room-objects').getBoundingClientRect();
      return { left:image.left, right:image.right, width:document.documentElement.clientWidth,
        offset:Math.abs(image.left - objects.left) + Math.abs(image.top - objects.top) };
    });
    assert(bounds.left <= 1 && bounds.right >= bounds.width - 1 && bounds.offset < 1,
      page.url() + ' artwork bounds ' + JSON.stringify(bounds));
  };
  await page.setViewportSize({width:320,height:568});
  await checkView('home-small',shortcuts);
  await rootsShortcut.click();
  await button('Add relative').waitFor();
  await visit('/');
  await page.setViewportSize({width:667,height:375});
  await checkView('home-wide',shortcuts);
  await page.setViewportSize({width:1366,height:768});
  await checkView('home-desktop',shortcuts);
  await shortcuts.getByRole('link',{name:'Calls'}).click();
  const invite = button('Invite family member');
  await checkView('calls-desktop',invite);
  await invite.click();
  await button('Direct invite').click();
  await page.getByPlaceholder('@rohan.doshi').waitFor();
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:360,height:740});
  await checkView('calls-phone',invite);
  await invite.click();
  await button('Code & link').waitFor();
  await button('Close').click();
  await button('Choose someone').click();
  await page.getByRole('heading',{name:'Call Someone Directly'}).waitFor();
  await page.setViewportSize({width:1920,height:995});
  for (const room of ['memories','calls','family','conversations','activities','together','settings','ai-companion']) {
    await visit('/'+room);
    await page.locator('.room-transition > div:not(.room-loading)').first().waitFor();
    await verifyArtwork();
    await checkView('full-'+room,room === 'memories' ? button('Preserve a Memory') : rootsShortcut);
  }
  await page.setViewportSize({width:761,height:1024});
  await checkView('roots-shortcut-tablet',rootsShortcut);
  await rootsShortcut.click();
  await button('Add relative').waitFor();
  console.log('Passed full-width room art and Our Roots navigation from mobile dock and header.');
  await page.setViewportSize({width:360,height:740});
  for (const current of ['administrator','member']) {
    role = current;
    await visit('/calls');
    await page.getByText('Aaji',{exact:true}).first().waitFor();
    assert.equal(await invite.count(),current === 'administrator' ? 1 : 0);
  }
  await visit('/');
  const album = page.waitForResponse('**/memories?*');
  await button('Today’s question').click();
  await page.waitForFunction(() => scrollY > 300);
  await album;
  assert(requests.some(path => path.endsWith('/memories')));
  role = 'owner';
  await page.setViewportSize({width:1366,height:768});
  const first = {id:'one',family_id:'home',kind:'direct',participant_ids:['me','a']};
  const second = {...first,id:'two',participant_ids:['b','me']};
  const created = {...first,id:'three',participant_ids:['me','c']};
  const members = [{...user,role},{id:'a',name:'Aaji'},{id:'b',name:'Yaksh'},{id:'c',name:'Riya'}];
  await page.route('**/families/home/members*', route => route.fulfill({json:members.map(m=>({role:'member',...m}))}));
  await page.route('**/api/v1/conversations*', route => {
    if (route.request().method() === 'GET') return route.fulfill({json:[first,second]});
    assert.deepEqual(route.request().postDataJSON().participant_ids,['me','c']);
    return route.fulfill({json:created});
  });
  await page.route('**/conversations/*/messages*', route => route.fulfill({json:{items:[],cursor:0}}));
  await visit('/family');
  await button('Message Yaksh').click();
  await page.waitForURL('**/conversations?thread=two');
  await page.getByRole('heading',{name:'Yaksh',exact:true}).waitFor();
  await checkView('chat-direct-desktop',page.locator('#chat-composer'));
  assert(!requests.some(p=>p.endsWith('/one/messages')));
  await page.setViewportSize({width:390,height:844});
  await visit('/family');
  await page.getByText('Riya',{exact:true}).first().click();
  await button('Message').click();
  await page.waitForURL('**/conversations?thread=three');
  await page.getByRole('heading',{name:'Riya',exact:true}).waitFor();
  await checkView('chat-direct-mobile',page.locator('#chat-composer'));
  await visit('/conversations?thread=unknown');
  await page.getByText('This chat is unavailable in this family.').waitFor();
  assert.equal(await page.locator('#chat-composer').count(),0);
  await page.unroute('**/families/home/members*');
  await page.unroute('**/api/v1/conversations*');
  await page.unroute('**/conversations/*/messages*');
  console.log('Passed direct chat selection, creation, composer visibility and stale-thread protection.');
  await rootsFlow(page, visit, button, checkView, requests);
  let unavailable = true;
  await page.route('**/api/v1/auth/me*', route => unavailable
    ? route.fulfill({status:503, json:{error:'unavailable'}})
    : route.fulfill({json:user}));
  await visit('/');
  await button('Try again').waitFor();
  assert.equal(new URL(page.url()).pathname, '/');
  unavailable = false;
  await button('Try again').click();
  await shortcuts.waitFor();
  const token = 'a'.repeat(43), receipt = 'b'.repeat(43);
  let opens = 0, previews = 0;
  await page.route('**/sharing/open', route => {
    assert.equal(route.request().postDataJSON().secret,token);
    return route.fulfill(++opens === 1 ? {json:{receipt}} : {status:410,json:{error:'closed'}});
  });
  await page.route('**/sharing/preview', route => {
    assert.equal(route.request().postDataJSON().secret,receipt);
    previews++;
    return route.fulfill({json:{family_name:'Chai House',inviter:'Aaji',id:'invitation',proof:'p'.repeat(64)}});
  });
  await visit('/join#'+token);
  await page.getByText('Chai House').waitFor();
  await visit('/join#'+token);
  await page.getByText(/already been opened or expired/).waitFor();
  assert.equal(previews,1);
  assert.equal(opens,2);
  assert.deepEqual(errors,[]);
  console.log('Passed sign-in preview, home shortcuts, deferred requests and Calls invite roles.');
} catch (error) {
  console.error(errors,page.url(),(await page.locator('body').innerText()).slice(-580));
  throw error;
} finally {
  await browser.close();
}
