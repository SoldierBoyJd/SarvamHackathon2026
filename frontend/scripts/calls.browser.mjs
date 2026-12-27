/** Browser regression test. Run with Playwright Core and a local Chromium executable. */
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const source = await readFile(new URL('../src/features/calls/CallTransport.ts', import.meta.url),'utf8');
const js = ts.transpileModule(source, {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required'],
});
try {
  const page = await browser.newPage();
  await page.addScriptTag({content:js.replace('export class CallTransport','window.Transport = class CallTransport')});
  for (const video of [false, true]) {
    const result = await page.evaluate(async video => {
      const sockets = [];
      const pcs = [];
      const Native = window.RTCPeerConnection;
      window.RTCPeerConnection = class extends Native {
        constructor(options) {
          super({...options,iceServers:[]});
          pcs.push(this);
        }
      };
      class Socket {
        static OPEN = 1;
        readyState = 1;
        constructor(){ sockets.push(this); }
        receive(frame){this.onmessage({data:JSON.stringify(frame)});}
        send(data){
          const frame=JSON.parse(data);
          const self=sockets.indexOf(this);
          queueMicrotask(()=>sockets[1-self].receive({...frame,peer:String(self)}));
        }
        close(){}
      }
      window.WebSocket=Socket;
      const ctx=new AudioContext();
      await ctx.resume();
      const streams = [0,1].map(i=>{
        const audio=ctx.createMediaStreamDestination();
        const tone=ctx.createOscillator();
        tone.frequency.value=330+i*110;
        tone.connect(audio);
        tone.start();
        return audio.stream;
      });
      const timers=[];
      const cameras=streams.map((s,i)=>{
        const canvas=document.createElement('canvas');
        canvas.width=160;canvas.height=120;
        const c=canvas.getContext('2d');
        timers.push(setInterval(()=>{
          c.fillStyle=i?'red':'blue';
          c.fillRect(0,0,160,120);
          c.fillStyle='white';
          c.fillRect(Math.floor(Date.now()/10)%150,10,10,10);
        },50));
        const track=canvas.captureStream(20).getVideoTracks()[0];
        if(video)s.addTrack(track);
        return track;
      });
      const started=performance.now();
      const seen=[{},{}];
      const players=[new Audio(),new Audio()];
      const analysers=players.map(()=>ctx.createAnalyser());
      const silent=ctx.createGain();
      silent.gain.value=0;
      silent.connect(ctx.destination);
      analysers.forEach(a=>a.connect(silent));
      const calls=streams.map((s,i)=>new window.Transport({id:'test'},s,
        {video,muted:false,sharing:false},peers=>{
          seen[i]=peers[1-i]??{};
          if (seen[i].stream && players[i].srcObject !== seen[i].stream) {
            players[i].srcObject=seen[i].stream;
            const mic=seen[i].stream.getAudioTracks()[0];
            if(mic)ctx.createMediaStreamSource(new MediaStream([mic])).connect(analysers[i]);
            players[i].volume=0;
            players[i].play().catch(()=>{});
          }
        }));
      for (const i of [0,1]) sockets[i].receive({type:'ready',peer:String(1-i),offer:i===0});
      async function waitForMedia(expectVideo) {
        const until=performance.now()+9000;
        let stats;
        do {
          await new Promise(r=>setTimeout(r,80));
          stats=await Promise.all(pcs.map(async (pc,i)=>{
            const rows=[...(await pc.getStats()).values()].filter(r=>r.type==='inbound-rtp');
            const bins=new Uint8Array(analysers[i].frequencyBinCount);
            analysers[i].getByteFrequencyData(bins);
            const peak=bins.indexOf(Math.max(...bins))*ctx.sampleRate/analysers[i].fftSize;
            return {audio:Math.abs(peak-(440-i*110))<40,peak,bytes:rows.map(r=>r.bytesReceived),
              video:rows.find(r=>r.kind==='video')?.framesDecoded??0};
          }));
          if(stats.length===2 && stats.every((s,i)=>s.audio && seen[i].connected &&
            (!expectVideo || (s.video>0 && seen[i].video && seen[i].stream.getVideoTracks().length))))return;
        }while(performance.now()<until);
        throw Error('Missing return media '+JSON.stringify({stats,context:ctx.state,
          states:pcs.map(p=>[p.signalingState,p.connectionState,p.iceConnectionState,
            p.localDescription?.sdp.match(/a=candidate/g)?.length,
            p.getTransceivers().map(t=>t.currentDirection)])}));
      }
      await waitForMedia(video);
      const ms=Math.round(performance.now()-started);
      if(!video){
        await Promise.all(calls.map(async (call,i)=>{
          streams[i].addTrack(cameras[i]);
          await call.replace('video',cameras[i],streams[i]);
          call.broadcast({video:true,muted:false,sharing:false});
        }));
        await waitForMedia(true);
      }
      calls.forEach(c=>c.close());
      players.forEach(p=>p.srcObject=null);
      timers.forEach(clearInterval);
      streams.forEach(s=>s.getTracks().forEach(t=>t.stop()));
      await ctx.close();
      window.RTCPeerConnection=Native;
      return {mode:video?'video':'voice + camera upgrade',firstBidirectionalMediaMs:ms};
    }, video);
    console.log(result);
  }
} finally {
  await browser.close();
}
