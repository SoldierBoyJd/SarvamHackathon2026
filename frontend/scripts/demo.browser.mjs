import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
// Chromium loads AudioWorklet modules outside Playwright's page routing.
const server=createServer((request,response)=>{
  if(request.url!=='/translation-pcm.js') return response.writeHead(404).end();
  response.writeHead(200,{'Content-Type':'application/javascript'});
  response.end(readFileSync('dist/translation-pcm.js'));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
server.unref();
const base = 'http://127.0.0.1:'+server.address().port;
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
const speech = key => page.waitForFunction(key => {
  const audio = document.querySelector('.demo-call audio');
  return audio?.currentSrc.endsWith('/'+key+'.mp3') && !audio.paused && audio.currentTime>.12;
},key);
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
  await click('Video call Aaji');
  await page.getByText('Talk with Aaji').waitFor();
  await snap('demo-mode');
  await click('Guided call · No mic');
  await speech('sunday-ritu-mr');
  await page.locator('.demo-avatar.speaking').waitFor();
  assert.equal(await page.locator('.demo-script [lang=en]').count(),0);
  await click('Translate');
  await speech('sunday-ritu-en');
  await page.getByText(/Will everyone be coming on Sunday/).waitFor();
  await snap('demo-start');
  // Deterministic video source for headless runners without camera drivers.
  await page.evaluate(()=>{
    navigator.mediaDevices.getUserMedia=async constraints=>{
      if (!constraints.video || constraints.audio !== false) throw Error('Unexpected media request');
      const canvas=document.createElement('canvas');
      canvas.width=320; canvas.height=240;
      const ctx=canvas.getContext('2d');
      const stream=canvas.captureStream(12);
      const paint=()=>{
        if(!stream.active) return;
        ctx.fillStyle='#45736c';
        ctx.fillRect(0,0,320,240);
        ctx.fillStyle='white';
        ctx.fillRect(155,Math.floor(performance.now()/10)%240,10,10);
        requestAnimationFrame(paint);
      };
      paint();
      return stream;
    };
  });
  await click('Camera on');
  await page.waitForFunction(()=>document.querySelector('.call-preview video')?.videoWidth>0);
  await page.evaluate(()=>{window.preview = document.querySelector('.call-preview video').srcObject});
  assert(await page.evaluate(()=>window.preview.active && !window.preview.getAudioTracks().length));
  await snap('demo-aaji');
  await click('Camera off');
  assert(await page.evaluate(()=>!window.preview.active));
  await click('Pause');
  await click('Minimize call');
  await click('Expand call');
  await click('Resume');
  await click('Mute');
  assert(await page.locator('.demo-call audio').evaluate(node=>node.muted));
  await click('Unmute');
  await click('Next line');
  await speech('rain-ritu-en');
  await click('Translate');
  await speech('rain-ritu-mr');
  await click('Camera on');
  await page.locator('.call-preview video').evaluate(node=>{
    const track=node.srcObject.getVideoTracks()[0];
    track.stop();
    track.dispatchEvent(new Event('ended'));
  });
  await page.getByText(/Camera disconnected/).waitFor();
  await click('Camera on');
  await page.waitForFunction(()=>document.querySelector('.call-preview video')?.srcObject?.active);
  await page.evaluate(()=>{window.preview = document.querySelector('.call-preview video').srcObject});
  await click('End call');
  assert(await page.evaluate(()=>!window.preview.active));
  const events=[];
  const audio=readFileSync('dist/demo-calls/sunday-ritu-mr.mp3').toString('base64');
  await page.route('**/api/v1/demo/calls/*',async route=>{
    const action=route.request().url().split('/').at(-1);
    const body=route.request().postDataJSON();
    assert.equal(body.share_with_sarvam,true);
    events.push(action);
    if(action==='start' && events.filter(e=>e==='start').length>2) return route.fulfill({status:429,json:{error:'visitor_limit'}});
    if(action==='turn') {
      assert(Buffer.from(body.pcm16,'base64').length<=320000);
      assert.equal(body.translated,false);
    }
    return route.fulfill({json:{token:'test',audio,turn:1,heard:'What are we cooking?',mr:'पोहे!',text:'Poha!',mood:'happy'}});
  });
  await page.evaluate(()=>{
    navigator.mediaDevices.getUserMedia=async constraints=>{
      if(!constraints.audio || constraints.video) throw Error('Unexpected device');
      const ctx=new AudioContext();
      const dest=ctx.createMediaStreamDestination();
      window.track=dest.stream.getAudioTracks()[0];
      window.say=()=>{
        const osc=ctx.createOscillator();
        osc.connect(dest);
        osc.start();osc.stop(ctx.currentTime+.55);
      };
      return dest.stream;
    };
  });
  await click('Video call Aaji');
  await click('Allow mic & start AI call');
  await page.locator('.demo-avatar.speaking').waitFor();
  await page.waitForTimeout(550);
  assert.deepEqual(events,['start']);
  await page.evaluate(()=>window.say());
  await page.getByText('You · What are we cooking?').waitFor();
  await click('Translate');
  await page.getByText('Poha!',{exact:true}).waitFor();
  await snap('demo-interactive');
  await click('Translate');
  await click('Translate');
  await click('Mute');
  assert(await page.evaluate(()=>!window.track.enabled));
  await click('Unmute');
  await click('End call');
  assert(await page.evaluate(()=>window.track.readyState==='ended'));
  assert.deepEqual(events,['start','turn','dub']);
  await click('Voice call Aaji');
  await click('Allow mic & start AI call');
  await page.getByText('Aaji is speaking').waitFor();
  assert.equal(await page.locator('.demo-avatar,.call-room video,.call-room [aria-label="Camera on"]').count(),0);
  await page.getByText('30s of inactivity · Mic off').waitFor({timeout:34000});
  assert(await page.evaluate(()=>window.track.readyState==='ended'));
  assert.deepEqual(events,['start','turn','dub','start']);
  await click('End call');
  await click('Voice call Aaji');
  await click('Allow mic & start AI call');
  await page.getByText(/Both AI calls used today/).waitFor();
  await speech('sunday-ritu-mr');
  assert(await page.evaluate(()=>window.track.readyState==='ended'));
  await click('End call');
  await page.unroute('**/api/v1/demo/calls/*');
  await page.evaluate(()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError')}});
  await click('Voice call Aaji');
  await click('Allow mic & start AI call');
  await page.getByText(/Microphone unavailable/).waitFor();
  await speech('sunday-ritu-mr');
  await click('End call');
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
  await click('Guided call · No mic');
  await speech('sunday-shubh-mr');
  await page.setViewportSize({width:1366,height:850});
  await snap('demo-aarav');
  await page.evaluate(()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError')}});
  await click('Camera on');
  await page.getByText(/Camera unavailable/).waitFor();
  assert.equal(await page.locator('.call-preview').count(),0);
  await click('End call');
  await page.evaluate(()=>{
    const play=HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play=function(){
      if (!this.closest('.demo-call')) return play.call(this);
      HTMLMediaElement.prototype.play=play;
      return Promise.reject(new DOMException('Requires gesture','NotAllowedError'));
    };
  });
  await click('Voice call Aarav');
  await click('Guided call · No mic');
  await click('Tap to hear');
  await speech('sunday-shubh-mr');
  assert.equal(await page.locator('.demo-avatar,.call-room video,.call-room [aria-label="Camera on"]').count(),0);
  await click('Translate');
  await speech('sunday-shubh-en');
  await snap('demo-voice');
  await speech('rain-shubh-en');
  for (const id of ['boats','photo','tea','goodbye']) {
    await click('Next line');
    await speech(id+'-shubh-en');
  }
  await click('Start over');
  await speech('sunday-shubh-en');
  await click('End call');
  await page.setViewportSize({width:390,height:844});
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
  console.log('Passed three demo profiles, shared answers and direct chat, spoken calls, translation, preview controls, reset and API isolation.');
} catch (error) {
  await snap('demo-fail');
  console.error(page.url(),await page.locator('body').innerText(),errors,requests);
  throw error;
} finally {server.close();await browser.close()}
