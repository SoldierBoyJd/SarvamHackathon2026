// Synthetic incoming media and an in-process provider stub. No network or microphone.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import react from '@vitejs/plugin-react';
import { build } from 'vite';

const entry = resolve('src/main.tsx').replaceAll('\\', '/');
const source = `
import { createRoot } from 'react-dom/client';
import { CallOverlay } from '@/features/calls/CallOverlay';
import { useCallStore } from '@/features/calls/callStore';
import { VoiceTranslation } from '@/features/translation/VoiceTranslation';
window.mount = (stream, url, mode) => {
  useCallStore.setState({
    session:{id:'one',status:'active',mode,title:'Nisha',startedAt:Date.now(),people:[{id:'b',state:'joined',name:'Nisha'}]},
    peers:{b:{stream, connected:true, video:false, muted:false, sharing:false}}, local:new MediaStream(),
  });
  window.end = () => useCallStore.setState({session:null,peers:{}});
  createRoot(document.getElementById('root')).render(<><CallOverlay/><VoiceTranslation url={url}/></>);
};
`;
const [bundle] = await build({
  envFile: false, configFile: false, logLevel: 'error',
  resolve: { alias: { '@': resolve('src') } },
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{name:'entry', enforce:'pre', load(id) { if (id === entry) return source; }}, react()],
  build: {write:false,lib:{entry,name:'Translation',formats:['iife']}},
});
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,
  args:['--autoplay-policy=no-user-gesture-required']});
// Worklet modules load in a separate audio thread outside normal page routing.
const moduleCode = await readFile('public/translation-pcm.js');
const server = createServer((req,res) => {
  if (req.url === '/translation-pcm.js') {
    res.writeHead(200,{'Content-Type':'application/javascript'});
    res.end(moduleCode);
  } else res.writeHead(404).end();
});
await new Promise(ok => server.listen(0,'127.0.0.1',ok));
try {
  for (const mode of ['voice','video']) {
    const errors = [];
    const page = await browser.newPage({viewport:{width:375,height:800}});
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(6000);
    let uploads = 0, starts = 0, frames = 0, closed = 0;
    let simulatedAudio;
    await page.route('**/*', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/') return route.fulfill({contentType:'text/html',body:'<div id="root"></div>'});
      if (path === '/translation-pcm.js') return route.fulfill({contentType:'text/javascript',body: await readFile('public/translation-pcm.js')});
      if (path !== '/api/v1/ai/voice-translation') return route.abort();
      const body = route.request().postDataJSON();
      assert.ok(body.share_with_sarvam && body.spoken && body.pcm16.length);
      uploads++;
      return route.fulfill({json:{text:'Translated note', audio:simulatedAudio}});
    });
    await page.routeWebSocket('**/ai/calls/one/translate', ws => {
      starts++;
      const index = starts;
      let replied = false;
      ws.onClose(() => {closed++;});
      ws.onMessage(data => {
        if (typeof data === 'string') {
          const body = JSON.parse(data);
          assert.equal(body.speaker, 'b');
          assert.equal(body.target, 'gu-IN');
          assert.ok(body.share_with_sarvam);
          assert.equal(body.spoken,index === 3);
          if (index === 2) return ws.send(JSON.stringify({type:'error',error:'provider_error'}));
          ws.send(JSON.stringify({type:'ready'}));
        } else {
          assert.equal(data.length, 2560);
          frames++;
          if (!replied && data.some(v => v)) {
            replied = true;
            ws.send(JSON.stringify({type:'caption',text:'નમસ્તે'}));
            if (index === 3) ws.send(JSON.stringify({type:'voice',audio:simulatedAudio}));
          }
        }
      });
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/');
    for (const file of bundle.output) {
      if (file.type === 'chunk') await page.addScriptTag({content:file.code});
      if (file.fileName.endsWith('.css')) await page.addStyleTag({content:file.source});
    }
    simulatedAudio = await page.evaluate(async mode => {
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function(...args) {
        window.voicePlayed = this.buffer.duration > 0;
        return start.apply(this,args);
      };
      const ctx = new AudioContext();
      const dest = ctx.createMediaStreamDestination();
      const osc = ctx.createOscillator();
      osc.connect(dest);
      osc.start();
      window.track = dest.stream.getAudioTracks()[0];
      const recorder = new MediaRecorder(dest.stream);
      const result = new Promise(ok => {recorder.ondataavailable = e => ok(e.data);});
      recorder.start();
      await new Promise(ok => setTimeout(ok, 480));
      recorder.stop();
      const reader = new FileReader();
      const url = new Promise(ok => {reader.onload = () => ok(reader.result);});
      reader.readAsDataURL(await result);
      window.mount(dest.stream,await url,mode);
      return (await url).split(',')[1];
    },mode);
    const click = name => page.getByRole('button',{name,exact:true}).click();
    await click('Translate');
    await page.locator('select').selectOption('gu-IN');
    assert.equal(starts,0);
    await click('Start translation');
    await page.getByText('નમસ્તે',{exact:true}).waitFor().catch(async e => {
      console.log({starts, frames, closed, errors, ui: await page.locator('body').innerText()});
      throw e;
    });
    assert.ok(frames > 0);
    await click('Stop translation');
    await page.waitForTimeout(150);
    assert.equal(closed,1);
    assert.equal(await page.evaluate(() => window.track.readyState), 'live');
    await click('Translate');
    await page.locator('select').selectOption('gu-IN');
    await click('Start translation');
    await page.getByRole('alert').waitFor();
    assert.equal(await page.evaluate(() => window.track.readyState), 'live');
    await page.getByRole('checkbox').check();
    await click('Start translation');
    await page.getByText('નમસ્તે',{exact:true}).waitFor();
    await page.waitForFunction(() => window.voicePlayed,null,{polling:100}).catch(async e=>{
      console.log({frames,closed,starts,errors,audio:simulatedAudio?.length,ui:await page.locator('body').innerText()});
      throw e;
    });
    await page.evaluate(() => window.end());
    await click('Translate voice note');
    assert.equal(uploads,0);
    await click('Translate this note');
    await page.getByText('Translated note',{exact:true}).waitFor();
    await page.getByLabel('Translated voice note').evaluate(el => el.play());
    await click('Close translation');
    await click('Translate voice note');
    assert.equal(uploads,1);
    assert.equal(starts,3);
    assert.equal(closed,3);
    assert.deepEqual(errors,[]);
    console.log(mode, 'opt-in, PCM, translated captions, stop, hang-up and note reuse passed');
    await page.close();
  }
} finally { server.close(); await browser.close(); }
