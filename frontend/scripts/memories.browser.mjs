// Run with CHROMIUM_PATH set. The family, signed storage and audio input are simulated.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

const main = resolve('src/main.tsx').replaceAll('\\','/');
const source = `
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLiveSessionActive, selectFamily } from '@/services/apnaaApi';
import { setActiveEncryptionFamily } from '@/crypto/e2eeAdapter';
import { MemoriesPage } from '@/features/memories/MemoriesPage';
import '@/styles/global.css';
import '@/styles/mobile.css';
setLiveSessionActive(true);
selectFamily({id:'self',name:'Nisha'},'family');
setActiveEncryptionFamily('family');
createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={['/memories?album=all']}>
    <MemoriesPage />
  </MemoryRouter></QueryClientProvider>);
`;
const [bundle] = await build({
  envFile:false, configFile:false, logLevel:'error',
  resolve:{alias:{'@':resolve('src')}},
  define:{'process.env.NODE_ENV':'"production"'},
  plugins:[{name:'memory-test',enforce:'pre',load(id) {
    if (id === main) return source;
    if (id.endsWith('/families/FamilyGate.tsx')) return "export const useFamilyHome = () => ({user:{id:'self',name:'Nisha'},active:{id:'family'}})";
  }},react(),tailwind()],
  build:{write:false,lib:{entry:main,name:'Memories',formats:['iife']}},
});
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,
  args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const page = await browser.newPage({viewport:{width:1140,height:870}});
const objects = new Map();
const errors = [];
let entry;
let failOnce = true;
page.on('pageerror',e=>errors.push(e.message));
page.setDefaultTimeout(7000);
const shot = async name => {
  if (process.env.MEMORY_SHOTS) await page.screenshot({
    path:resolve(process.env.MEMORY_SHOTS,name + '.png'),animations:'disabled',
  });
};
try {
  await page.route('**/*',async route=>{
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace('/api/v1/','');
    const json = data => route.fulfill({json:data});
    if (path === '/') return route.fulfill({contentType:'text/html',body:'<body style="background:#372214;color:white"><div id="root"></div></body>'});
    if (url.hostname === 'storage.test') {
      if (req.method() === 'PUT') {
        if (failOnce) {failOnce=false;return route.fulfill({status:503});}
        objects.set(path,req.postDataBuffer());
        return route.fulfill({status:200});
      }
      return route.fulfill({body:objects.get(path),contentType:'application/octet-stream'});
    }
    if (path === 'devices/current') return json({id:'device',user_id:'self'});
    if (path.endsWith('/members')) return json([{id:'self',name:'Nisha',role:'owner'},{id:'b',name:'Sam',role:'member'}]);
    if (path.endsWith('/key-exchange')) return json({boxes:[],devices:[],existing:[]});
    if (path.endsWith('/encryption-key')) return json(true);
    if (path.startsWith('media/')) {
      const id = path === 'media/upload-session' ? crypto.randomUUID() : path.split('/')[1];
      if (path.endsWith('/finalize')) return objects.has('/'+id) ? json(true) :
        route.fulfill({status:409,json:{error:'incomplete'}});
      return json({id,url:'https://storage.test/'+id,headers:{'Content-Type':'application/octet-stream'}});
    }
    if (path === 'families/family/memories' || path === 'memories/entry') {
      if (req.method() === 'GET') return json(entry ? [entry] : []);
      const body=req.postDataJSON();
      if (entry) assert.equal(body.version,entry.version);
      entry={...body,attachment_ids:body.attachment_ids.toReversed(),id:'entry',author_id:'self',version:(entry?.version||0)+1,has_responses:false};
      return json(entry);
    }
    return route.abort();
  });
  async function load(){
    await page.goto('http://localhost/');
    for (const f of bundle.output) {
      if (f.fileName.endsWith('.css')) await page.addStyleTag({content:f.source});
      if (f.type === 'chunk') await page.addScriptTag({content:f.code});
    }
  }
  const button = name=>page.getByRole('button',{name,exact:true});
  const click = name=>button(name).click();
  const dialog=page.locator('dialog');
  await load();
  await click('Preserve a Memory');
  await button('Sam').waitFor();
  await shot('new');
  await page.getByLabel('Title',{exact:true}).fill('Sunday on the terrace');
  await page.getByLabel('Memory date').fill('2020-06-21');
  await click('Sam');
  const jpg = await page.evaluate(()=>{
    const c=document.createElement('canvas');
    c.width=440;c.height=260;
    const g=c.getContext('2d');
    g.fillStyle='#d27033';g.fillRect(0,0,440,260);
    return c.toDataURL('image/jpeg').split(',')[1];
  });
  await page.getByLabel('Photos',{exact:true}).setInputFiles({name:'sun.jpg',mimeType:'image/jpeg',buffer:Buffer.from(jpg,'base64')});
  await dialog.locator('.memory-stage img').waitFor();
  await page.getByLabel('Attachment caption').fill('Sunset');
  await click('Record');
  await button('Stop').waitFor();
  await page.waitForTimeout(600);
  await click('Stop');
  await dialog.locator('audio').waitFor();
  await page.getByLabel('Files',{exact:true}).setInputFiles({name:'letter.txt',mimeType:'text/plain',buffer:Buffer.from('private letter')});
  await dialog.getByText('letter.txt',{exact:true}).waitFor();
  await click('Save to Archive');
  await dialog.getByRole('alert').waitFor();
  assert.equal(await page.getByLabel('Title',{exact:true}).inputValue(),'Sunday on the terrace');
  await click('Save to Archive');
  await dialog.waitFor({state:'detached'});
  assert.equal(objects.size,3);
  assert.equal(entry.attachment_ids.length,3);
  assert.equal(entry.day,'2020-06-21');
  assert.ok(!JSON.stringify(entry).includes('Sunday'));
  for (const data of objects.values()) assert.ok(!data.includes('private letter'));
  await load();
  await click('Gallery Frame');
  await page.locator('.memory-media:visible img[src^="blob:"]').waitFor();
  await page.getByText('Sunset',{exact:true}).first().waitFor();
  await click('Next attachment');
  await page.locator('.memory-media:visible audio').evaluate(a=>a.play());
  await click('Next attachment');
  await page.locator('.memory-media:visible').getByText('letter.txt').waitFor();
  const content = await page.locator('a.memory-download:visible').evaluate(async a=>(await fetch(a.href)).text());
  assert.equal(content,'private letter');
  await page.setViewportSize({width:375,height:765});
  await click('Edit memory');
  await dialog.locator('.memory-stage img').waitFor();
  await shot('mobile');
  assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await click('Remove');await click('Remove');await click('Remove');
  await page.getByLabel('Story',{exact:true}).fill('A quiet evening');
  await click('Save changes');
  await dialog.waitFor({state:'detached'});
  assert.equal(entry.attachment_ids.length,0);
  await load();
  await click('Edit memory');
  assert.equal(await dialog.locator('textarea').inputValue(),'A quiet evening');
  await page.getByLabel('Photos',{exact:true}).setInputFiles({name:'again.jpg',mimeType:'image/jpeg',buffer:Buffer.from(jpg,'base64')});
  await dialog.locator('.memory-stage img').waitFor();
  const video = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const recorder = new MediaRecorder(canvas.captureStream(10),{mimeType:'video/webm'});
    const result = new Promise(ok => { recorder.ondataavailable = e => ok(e.data); });
    recorder.start();
    for (let i=0;i<6;i++) {
      ctx.fillRect(i*20,0,15,20);
      await new Promise(ok => setTimeout(ok,120));
    }
    recorder.stop();
    return Array.from(new Uint8Array(await (await result).arrayBuffer()));
  });
  await page.getByLabel('Video',{exact:true}).setInputFiles({name:'clip.webm',mimeType:'video/webm',buffer:Buffer.from(video)});
  await dialog.locator('video').waitFor();
  const bigFile = Buffer.alloc(5*1024*1024+25,9);
  bigFile[0] = 22;
  await page.getByLabel('Files',{exact:true}).setInputFiles({name:'large.bin',mimeType:'application/octet-stream',buffer:bigFile});
  await dialog.getByText('large.bin',{exact:true}).waitFor();
  await click('Save changes');
  await dialog.waitFor({state:'detached'});
  await load();
  await page.locator('.mobile-memory-sheet .memory-media img[src^="blob:"]').waitFor();
  await click('Next attachment');
  await page.locator('.mobile-memory-sheet video').evaluate(v=>v.play());
  await click('Next attachment');
  await page.locator('.mobile-memory-sheet').getByText('large.bin').waitFor();
  const bytes = await page.locator('a.memory-download:visible').evaluate(async a=>{
    const data = new Uint8Array(await (await fetch(a.href)).arrayBuffer());
    return [data.length,data[0],data.at(-1)];
  });
  assert.deepEqual(bytes,[bigFile.length,22,9]);
  assert.equal(entry.version,3);
  assert.deepEqual(errors,[]);
  console.log('Passed: photos, voice, video, multipart files, retry, encryption, reload, mobile editing and text-only memories.');
} catch(e) {
  console.error(errors, (await page.locator('body').innerText()).slice(-650));
  throw e;
} finally { await browser.close(); }
