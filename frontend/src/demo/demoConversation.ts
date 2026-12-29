import dialogue from './dialogue.json';

type Phase = 'starting'|'listening'|'hearing'|'thinking'|'translating'|'speaking'|'done';
export type LiveLine = {
  phase:Phase; turn:number; heard:string; mr:string; en:string; mood:string; levels:string;
};
type Reply = {token:string; turn:number; heard:string; mr:string; en:string|null; mood:string; audio:string};
type Language = 'mr'|'en';

export const initialLine:LiveLine = {phase:'starting',turn:0,heard:'',mr:'',en:'',mood:'warm',levels:''};

// translation-pcm.js sends 80 ms per frame. Keep a short lead-in to avoid clipping
// the first syllable. Trim trailing quiet before uploading a single spoken turn.
class SpeechGate {
  frames:ArrayBuffer[] = [];
  loud = 0;
  quiet = 0;
  active = false;
  push(buffer:ArrayBuffer, interrupt:boolean) {
    const words = new Int16Array(buffer);
    let energy = 0;
    for (const word of words) energy += word*word;
    const voiced = energy / words.length > (interrupt?1150:420)**2;
    this.frames.push(buffer);
    if (!this.active) {
      if (this.frames.length>5) this.frames.shift();
      this.loud = voiced ? this.loud+1 : 0;
      if (this.loud >= (interrupt?4:3)) this.active = true;
      return;
    }
    this.quiet = voiced ? 0 : this.quiet+1;
    if (this.frames.length<125 && this.quiet<9) return;
    const chunks = this.frames.slice(0,this.frames.length-Math.max(0,this.quiet-2));
    return btoa(chunks.map(frame=>String.fromCharCode(...new Uint8Array(frame))).join(''));
  }
}

function mouthLevels(sound:AudioBuffer) {
  const samples = sound.getChannelData(0);
  const step = Math.round(sound.sampleRate/24);
  let result = '';
  for (let i=0;i<samples.length;i+=step) {
    let energy = 0;
    for (const value of samples.subarray(i,i+step)) energy += value*value;
    result += Math.min(15,Math.round(Math.sqrt(energy/step)*115)).toString(16);
  }
  return result;
}

class DemoUnavailable extends Error {}

export class DemoConversation {
  private context = new AudioContext();
  private output = this.context.createGain();
  private controller = new AbortController();
  private mic?:MediaStream;
  private processor?:AudioWorkletNode;
  private player?:AudioBufferSourceNode;
  private started = 0;
  private timer?:number;
  private token = '';
  private blocked = false;
  private gate = new SpeechGate();
  private clips:Partial<Record<Language,AudioBuffer>> = {};
  private line = initialLine;
  private language:Language;
  private name:string;
  private voice:string;
  private update:(line:LiveLine)=>void;
  private fallback:(message:string)=>void;

  constructor(name:string, feminine:boolean, translated:boolean, update:(line:LiveLine)=>void,
              fallback:(message:string)=>void) {
    this.name = name;
    this.voice = feminine?'ritu':'shubh';
    this.language = translated?'en':'mr';
    this.update = update;
    this.fallback = fallback;
    this.output.connect(this.context.destination);
  }

  get currentTime() { return this.context.currentTime-this.started; }
  private get closed() { return this.controller.signal.aborted; }

  private show(patch:Partial<LiveLine>) {
    if (this.closed) return;
    this.line = {...this.line,...patch};
    this.update(this.line);
  }

  private idle() {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(()=>this.finish(),30000);
  }

  private finish() {
    this.show({phase:'done'});
    this.close();
  }

  private fail(error:unknown) {
    if (this.closed) return;
    this.close();
    this.fallback(error instanceof DemoUnavailable ? error.message :
      'Live replies are unavailable. Continuing with the guided call.');
  }

  private async post<T>(action:string, data:object):Promise<T> {
    const timeout = window.setTimeout(()=>this.fail(null),22000);
    try {
      const result = await fetch('/api/v1/demo/calls/'+action,{
        method:'POST', credentials:'same-origin', signal:this.controller.signal,
        headers:{'Content-Type':'application/json','X-Apnaa':'1'},
        body:JSON.stringify({...data,share_with_sarvam:true}),
      });
      const body = await result.json();
      if (!result.ok) {
        if (body.error==='visitor_limit') throw new DemoUnavailable('Both AI calls used today. Enjoy unlimited guided calls.');
        if (body.error==='budget') throw new DemoUnavailable('AI limit reached. Continuing with the free guided call.');
        if (body.error==='no_speech') throw new DemoUnavailable('No clear speech detected. Continuing with the guided call.');
        throw new Error();
      }
      return body;
    } finally { clearTimeout(timeout); }
  }

  async start() {
    this.idle();
    try {
      const resume = this.context.resume().then(()=>true,()=>false);
      const stream = await navigator.mediaDevices.getUserMedia({
        audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1},video:false,
      });
      if (this.closed) { stream.getTracks().forEach(t=>t.stop()); return; }
      this.mic = stream;
      const track = stream.getAudioTracks()[0];
      track.enabled = !this.blocked;
      track.onended = ()=>this.fail(new DemoUnavailable('Microphone disconnected. Continuing with the guided call.'));
      if (!await resume || this.closed) throw new Error('Audio unavailable');
      await this.context.audioWorklet.addModule('/translation-pcm.js');
      if (this.closed) return;
      const processor = this.processor = new AudioWorkletNode(this.context,'translation-pcm',{
        channelCount:1,channelCountMode:'explicit',
      });
      processor.port.onmessage = event=>this.listen(event.data);
      this.context.createMediaStreamSource(stream).connect(processor).connect(this.context.destination);
    } catch {
      this.fail(new DemoUnavailable('Microphone unavailable. You can still enjoy the guided call.'));
      return;
    }
    try {
      const {token} = await this.post<{token:string}>('start',{name:this.name});
      if (this.closed) return;
      this.token = token;
      this.idle();
      this.show({...dialogue.sunday});
      await this.play();
    } catch (error) { this.fail(error); }
  }

  setBlocked(blocked:boolean) {
    this.blocked = blocked;
    this.output.gain.value = blocked?0:1;
    this.mic?.getTracks().forEach(track=>{track.enabled=!blocked;});
    if (blocked) {
      this.gate = new SpeechGate();
      if (this.line.phase==='hearing') this.show({phase:'listening'});
    }
  }

  private listen(frame:ArrayBuffer) {
    const {phase,turn} = this.line;
    if (this.closed || this.blocked || turn>=5 || !['speaking','hearing','listening'].includes(phase)) return;
    const speaking = phase==='speaking';
    if (speaking && this.currentTime<.35) return;
    const data = this.gate.push(frame,speaking);
    if (this.gate.active && phase!=='hearing') {
      this.stopPlayback();
      this.show({phase:'hearing'});
    }
    if (data) void this.respond(data);
  }

  private async respond(pcm16:string) {
    this.show({phase:'thinking'});
    this.gate = new SpeechGate();
    clearTimeout(this.timer);
    const lang = this.language;
    try {
      const reply = await this.post<Reply>('turn',{token:this.token,pcm16,translated:lang==='en'});
      if (this.closed) return;
      this.token = reply.token;
      this.idle();
      this.clips = {[lang]:await this.decode(reply.audio)};
      this.show({turn:reply.turn,mr:reply.mr,en:reply.en??'',heard:reply.heard,mood:reply.mood});
      if (reply.turn===5) this.releaseMic();
      await this.play();
    } catch (error) { this.fail(error); }
  }

  translate(enabled:boolean) {
    const lang = enabled?'en':'mr';
    if (this.closed || this.language===lang) return;
    this.language = lang;
    // A pending reply will use the latest selection. Never issue parallel dubs.
    if (['speaking','listening','done'].includes(this.line.phase)) {
      void this.play().catch(error=>this.fail(error));
    }
  }

  private decode(audio:string) {
    return this.context.decodeAudioData(Uint8Array.from(atob(audio),c=>c.charCodeAt(0)).buffer);
  }

  private async play():Promise<void> {
    if (this.closed) return;
    this.stopPlayback();
    this.gate = new SpeechGate();
    const lang = this.language;
    let sound = this.clips[lang];
    if (!sound) {
      this.show({phase:'translating'});
      if (!this.line.turn) {
        const result = await fetch('/demo-calls/sunday-'+this.voice+'-'+lang+'.mp3',{signal:this.controller.signal});
        sound = await this.context.decodeAudioData(await result.arrayBuffer());
      } else {
        const dub = await this.post<{audio:string;text:string;token:string}>('dub',{token:this.token});
        if (this.closed) return;
        this.token = dub.token;
        this.idle();
        if (lang==='en') this.show({en:dub.text});
        sound = await this.decode(dub.audio);
      }
      if (this.closed) return;
      this.clips[lang] = sound;
      if (lang!==this.language) return this.play();
    }
    const node = this.player = this.context.createBufferSource();
    node.buffer = sound;
    node.connect(this.output);
    node.onended = ()=>{
      if (this.line.turn===5) this.show({phase:'done'});
      else this.show({phase:'listening'});
    };
    this.started = this.context.currentTime;
    node.start();
    this.show({phase:'speaking',levels:mouthLevels(sound)});
  }

  private stopPlayback() {
    if (!this.player) return;
    this.player.onended = null;
    this.player.stop();
    this.player.disconnect();
    this.player = undefined;
  }

  private releaseMic() {
    this.mic?.getTracks().forEach(t=>t.stop());
    this.processor?.port.close();
    this.processor?.disconnect();
    this.processor = undefined;
    this.mic = undefined;
  }

  close() {
    if (this.closed) return;
    this.controller.abort();
    clearTimeout(this.timer);
    this.stopPlayback();
    this.releaseMic();
    this.token = '';
    this.clips = {};
    void this.context.close();
  }
}
