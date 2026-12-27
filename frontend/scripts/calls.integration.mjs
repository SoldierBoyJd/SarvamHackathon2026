/** Invoked by backend/tests/test_call_browser.py using disposable test sessions. */
import { chromium } from 'playwright-core';
import { build } from 'vite';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

let input='';
for await (const chunk of process.stdin) input+=chunk;
const {origin, users, family, conversation} = JSON.parse(input);
const bundle = await build({
  configFile:false, envFile:false, logLevel:'error',
  define:{'process.env.NODE_ENV':JSON.stringify('production')},
  resolve:{alias:{'@':resolve('src')}},
  build:{write:false,lib:{entry:resolve('src/features/calls/callStore.ts'),name:'Calls',formats:['iife']}},
  plugins:[{
    name:'call-test',
    transform(code,id){
      if(id.endsWith('/callStore.ts')) return code+
        "\nexport {selectFamily,setLiveSessionActive} from '@/services/apnaaApi'; export {useToastStore} from '@/components/feedback/Toast';";
    },
  }],
});
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,
  args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
try {
  const errors=[];
  const pages=await Promise.all(users.map(async user=>{
    const page=await browser.newPage();
    page.on('pageerror',error=>errors.push(error.message));
    page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname]);});
    await page.context().addCookies([{name:'apnaa-test',value:user.cookie,url:origin+'/',httpOnly:true,secure:false}]);
    await page.goto(origin+'/health');
    assert.equal(await page.evaluate(async()=> (await fetch('/api/v1/auth/me')).status),200);
    await page.addScriptTag({content:bundle[0].output[0].code});
    await page.evaluate(async ({id,family})=>{
      Calls.setLiveSessionActive(true);
      Calls.selectFamily({id,name:'test'},family);
      window.state=Calls.useCallStore.getState;
      // Render deterministic frames independent of the machine's video capture drivers.
      const getFakeMedia=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia=async constraints=>{
        const stream=await getFakeMedia({audio:true});
        if (constraints.video) {
          const canvas=document.createElement('canvas');
          const gfx=canvas.getContext('2d');
          const timer=setInterval(()=>{
            gfx.fillStyle='blue';
            gfx.fillRect(0,0,300,150);
            gfx.fillStyle='white';
            gfx.fillRect(Date.now()/10%280,12,16,16);
          },50);
          const track=canvas.captureStream(20).getVideoTracks()[0];
          stream.addTrack(track);
          stream.addEventListener('inactive',()=>clearInterval(timer));
        }
        return stream;
      };
      const player = document.createElement('video');
      player.autoplay = true;
      player.playsInline = true;
      player.volume = 0;
      document.body.appendChild(player);
      Calls.useCallStore.subscribe(s=>{
        const stream=Object.values(s.peers)[0]?.stream;
        if(player.srcObject!==stream) player.srcObject=stream??null;
      });
      const Native=WebSocket;
      window.WebSocket=class extends Native {
        send(data){
          if(window.drop && JSON.parse(data).type===window.drop) {
            window.drop=null;
            return;
          }
          super.send(data);
        }
      };
      const ws=window.events=new WebSocket('ws://'+location.host+'/api/v1/ws');
      ws.onmessage=e=>{
        const frame=JSON.parse(e.data);
        if(frame.type==='call' && !(window.missEnd && frame.state==='ended')) {
          void state().handleCallEvent(frame.id,frame.state);
        }
      };
      await new Promise((ok,fail)=>{ws.onopen=ok;ws.onerror=fail;});
    },{id:user.id,family});
    return page;
  }));
  const [a,b]=pages;
  for(const mode of ['video','voice']){
    await a.evaluate(({mode,target,conversation})=>{
      window.drop=mode==='video'?'offer':null;
      return state().startOutgoingCall(mode,'Test',[target],conversation);
    },{mode,target:users[1].id,conversation});
    await b.waitForFunction(()=>state().session?.status==='incoming',null,{timeout:10000});
    await b.evaluate(mode=>{
      window.drop=mode==='voice'?'answer':null;
      return state().acceptIncomingCall();
    },mode);
    await Promise.all(pages.map(p=>p.waitForFunction(mode=>{
      const peer=Object.values(state().peers)[0];
      return state().session?.status==='active' && peer?.stream.getAudioTracks().some(t=>!t.muted)
        && (mode==='voice'||peer.stream.getVideoTracks().some(t=>!t.muted));
    },mode,{timeout:25000,polling:100}))).catch(async error=>{
      console.log(mode, errors, JSON.stringify(await Promise.all(pages.map(p=>p.evaluate(()=>({
        status:state().session?.status,video:state().video,notice:state().notice,media:Object.values(state().peers).map(peer=>({
          connected:peer.connected,tracks:peer.stream.getTracks().map(t=>[t.kind,t.muted])})),
      }))))));
      throw error;
    });
    const id=await a.evaluate(()=>state().session.id);
    assert.equal(await (mode==='video'?a:b).evaluate(()=>window.drop),null);
    if (mode==='video') {
      await Promise.all(pages.map(p=>p.evaluate(()=>state().endCall())));
    } else {
      // Force the initiator to discover the remote hang-up via the next GET.
      await a.evaluate(()=>{window.missEnd=true;});
      await b.evaluate(()=>state().endCall());
    }
    await Promise.all(pages.map(p=>p.waitForFunction(()=>!state().session && Calls.useToastStore.getState().toasts.some(t=>t.message==='Call ended.'),null,{polling:100,timeout:12000})));
    await a.waitForFunction(async id=>(await (await fetch('/api/v1/calls/'+id+'?include_ice=false')).json()).state==='ended',id);
    assert.deepEqual(errors,[]);
    console.log(mode,'two-way media, hang-up and final status passed');
  }
  await Promise.all(pages.map(p=>p.evaluate(()=>window.events.close())));
} finally {
  await browser.close();
}
