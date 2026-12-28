// Exercise local production assets with mocked family data and slow CPU.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const origin = 'https://apnaa.test';
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH});
try {
  const page = await browser.newPage({viewport:{width:390,height:844}, deviceScaleFactor:2,
    hasTouch:true, isMobile:true, serviceWorkers:'block'});
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  await cdp.send('Emulation.setHardwareConcurrencyOverride',{hardwareConcurrency:2});
  await page.addInitScript(() => {
    sessionStorage.setItem('apnaa:welcomed','yes');
    window.tasks = [];
    new PerformanceObserver(list => window.tasks.push(...list.getEntries().map(e => e.duration)))
      .observe({type:'longtask',buffered:true});
  });
  await page.routeWebSocket('**/*', () => {});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const p = url.pathname;
    if (!p.startsWith('/api/')) return route.fulfill({path:resolve('dist',p.includes('.')?p.slice(1):'index.html')});
    const profile = {id:'me',name:'Nisha',device_id:'device',families:[{id:'home',name:'Home'}]};
    const json = p.endsWith('/auth/me') ? profile : p.endsWith('/members') ?
      [{...profile,role:'owner'}, {id:'a',name:'Aaji',role:'member'}] :
      p.endsWith('/key-exchange') ? {boxes:[],devices:[],existing:[]} : [];
    return route.fulfill({json});
  });
  await page.goto(origin + '/');
  await page.getByRole('navigation',{name:'Family shortcuts'}).waitFor();
  await page.waitForTimeout(2000);
  const metrics = await page.evaluate(async () => {
    const canvas = document.querySelector('.particle-layer canvas');
    const ambient = document.querySelector('.room-art canvas');
    const slot = document.querySelector('.particle-slot');
    const width = slot.getBoundingClientRect().width;
    const intervals = [];
    window.tasks.length = 0;
    let previous = performance.now();
    const start = previous;
    await new Promise(done => {
      function frame(t) {
        intervals.push(t - previous);
        previous = t;
        const elapsed = t - start;
        if (elapsed > 900) window.scrollTo(0, Math.round(240 * (1 - Math.cos((elapsed-900)/400))));
        if (elapsed < 3350) requestAnimationFrame(frame);
        else done();
      }
      requestAnimationFrame(frame);
    });
    return {particleSide:canvas.width, slot:Math.round(width), roomWidth:ambient.width,
      frames:intervals.length, longTasks:window.tasks.length, p95:Math.round(intervals.sort((a,b)=>a-b)[Math.floor(intervals.length*.95)])};
  });
  console.log('Mobile 4x CPU slowdown',metrics);
  assert.deepEqual(errors,[]);
  assert(metrics.slot > 0 && metrics.frames > 0);
} finally { await browser.close(); }
