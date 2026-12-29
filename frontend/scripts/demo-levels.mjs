// Precompute 24 mouth positions per second. No microphone or Web Audio needed during calls.
import {chromium} from 'playwright-core';
import {readFileSync, writeFileSync} from 'node:fs';
const lines = JSON.parse(readFileSync('src/demo/dialogue.json', 'utf8'));
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true});
try {
  const page = await browser.newPage();
  const levels = {};
  for (const slug of Object.keys(lines)) for (const voice of ['ritu','shubh']) for (const lang of ['mr','en']) {
    const key = [slug,voice,lang].join('-');
    levels[key] = await page.evaluate(async bytes => {
      const ctx = new OfflineAudioContext(1,1,24000);
      const sound = await ctx.decodeAudioData(Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)).buffer);
      const samples = sound.getChannelData(0), step = sound.sampleRate / 24;
      const energy = [];
      for(let i=0;i<samples.length;i+=step) {
        let total=0;
        for(const x of samples.subarray(i,i+step)) total+=x*x;
        energy.push(Math.sqrt(total/step));
      }
      const peak = [...energy].sort((a,b)=>a-b)[Math.floor(energy.length*.94)];
      if(!(sound.duration>1 && peak>.01)) throw Error('Missing speech');
      return energy.map(x=>Math.round(15*Math.min(1,x/peak)**.72).toString(16)).join('');
    }, readFileSync('public/demo-calls/'+key+'.mp3').toString('base64'));
  }
  writeFileSync('src/demo/levels.json', JSON.stringify(levels,null,2)+'\n');
  console.log('Decoded', Object.keys(levels).length, 'speech clips');
} finally { await browser.close(); }
