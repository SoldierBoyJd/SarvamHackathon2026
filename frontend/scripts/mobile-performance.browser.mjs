// Exercise local production assets with mocked family data and slow CPU.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const origin = 'https://apnaa.test';
const fallback = process.env.NO_WEBGL === '1';
const dense = process.env.DENSE_PHONE === '1';
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH,
  args:fallback ? ['--disable-webgl'] : []});
try {
  const page = await browser.newPage({viewport:{width:390,height:844}, deviceScaleFactor:dense ? 3 : 2,
    hasTouch:true, isMobile:true, serviceWorkers:'block'});
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  await cdp.send('Emulation.setHardwareConcurrencyOverride',{hardwareConcurrency:dense ? 6 : 2});
  await cdp.send('Performance.enable');
  const performanceMetrics = async () => Object.fromEntries(
    (await cdp.send('Performance.getMetrics')).metrics.map(({name,value}) => [name,value]));
  await page.addInitScript(() => {
    sessionStorage.setItem('apnaa:welcomed','yes');
    window.scrollStats = {uploads:0, draws:0, beads:0, pathSamples:0};
    const sample = SVGGeometryElement.prototype.getPointAtLength;
    SVGGeometryElement.prototype.getPointAtLength = function(length) {
      window.scrollStats.pathSamples++;
      return sample.call(this,length);
    };
    const gl = WebGL2RenderingContext.prototype;
    for (const method of ['bufferData','bufferSubData','drawArraysInstanced']) {
      const original = gl[method];
      gl[method] = function(...args) {
        if (this.canvas.parentElement?.classList.contains('particle-layer')) {
          if (method === 'drawArraysInstanced') {
            window.scrollStats.draws++;
            window.scrollStats.beads = args[3];
          } else window.scrollStats.uploads++;
        }
        return original.apply(this,args);
      };
    }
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
  if (process.env.CPU_PROFILE) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.start');
  }
  const before = await performanceMetrics();
  const metrics = await page.evaluate(async () => {
    const canvas = document.querySelector('.particle-layer canvas');
    const ambient = document.querySelector('.room-art canvas');
    const slot = document.querySelector('.particle-slot');
    const width = slot.getBoundingClientRect().width;
    const intervals = [];
    window.scrollStats.uploads = window.scrollStats.draws = 0;
    window.tasks.length = 0;
    let previous = performance.now();
    const start = previous;
    await new Promise(done => {
      function frame(t) {
        intervals.push(t - previous);
        previous = t;
        const elapsed = t - start;
        window.scrollTo(0, Math.round(550 * (1 - Math.cos(Math.min(1,elapsed/3600)*2*Math.PI))));
        if (elapsed < 3600) requestAnimationFrame(frame);
        else done();
      }
      requestAnimationFrame(frame);
    });
    return {...window.scrollStats, particleSide:canvas.width, slot:Math.round(width), roomWidth:ambient.width,
      frames:intervals.length, longTasks:window.tasks.length, p95:Math.round(intervals.sort((a,b)=>a-b)[Math.floor(intervals.length*.95)])};
  });
  const after = await performanceMetrics();
  if (process.env.CPU_PROFILE) {
    const {profile} = await cdp.send('Profiler.stop');
    console.log(profile.nodes.sort((a,b)=>b.hitCount-a.hitCount).slice(0,15)
      .map(n=>[n.callFrame.functionName,n.callFrame.url.split('/').pop(),n.callFrame.lineNumber,n.hitCount]));
  }
  console.log('Mobile 4x CPU slowdown', {dense, fallback, ...metrics, layouts:after.LayoutCount-before.LayoutCount,
    scriptMs:Math.round(1000*(after.ScriptDuration-before.ScriptDuration))});
  assert(metrics.slot > 0 && metrics.frames > 0);
  assert.equal(metrics.pathSamples,0,'SVG sampling must stay out of the live animation');
  assert(metrics.particleSide <= 640, 'unexpected high-density mobile surface');
  if (!fallback) {
    assert(metrics.draws > 0 && metrics.beads >= 3200);
    assert.equal(metrics.uploads,0,'scrolling should only change shader uniforms');
  }
  for (const y of [0,422,844,920]) {
    await page.evaluate(y => window.scrollTo(0,y),y);
    await page.waitForTimeout(250);
    const result = await page.evaluate(() => {
      const canvas = document.querySelector('.particle-layer canvas');
      const art = canvas.getBoundingClientRect();
      const slot = document.querySelector('.particle-slot').getBoundingClientRect();
      const gl = canvas.getContext('webgl2');
      return {error:gl?.getError() ?? 0, offset:Math.hypot(art.x+art.width/2-slot.x-slot.width/2,
        art.y+art.height/2-slot.y-slot.height/2), y:slot.y+slot.height/2};
    });
    assert.equal(result.error,0,'particle shader should render without GL errors');
    assert(result.offset < 2,'particle touch target drifted at ' + y + ': ' + result.offset);
    if (y === 844) assert(Math.abs(result.y - 844*.18) < 2);
    if (process.env.SCREENSHOTS && (y === 0 || y === 844))
      await page.screenshot({path:resolve(process.env.SCREENSHOTS,`particles-${fallback?'2d':'gl'}-${y}.png`)});
  }
  await page.evaluate(() => window.scrollTo(0,0));
  await page.locator('.particle-slot').tap({timeout:5000});
  // Start a vertical swipe on the draggable heart itself. Pointer capture
  // for horizontal spins should still allow native page scrolling.
  const box = await page.locator('.particle-slot').boundingBox();
  const point = {x:box.x+box.width/2, y:box.y+box.height/2};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart', touchPoints:[point]});
  for (let i=1; i<=10; i++) {
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',
      touchPoints:[{x:point.x,y:point.y-i*16}]});
  }
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd', touchPoints:[]});
  await page.waitForFunction(() => scrollY > 50,null,{timeout:3000});
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
