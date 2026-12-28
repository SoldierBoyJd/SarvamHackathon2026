import { useRef, useState } from 'react';
import { Mic, Square, Sparkles, Volume2 } from 'lucide-react';
import { apnaaApi } from '@/services/apnaaApi';
import { openFile, fileKind } from '@/services/memoryMedia';
import { pcm16 } from '@/features/translation/pcm16';
import type { MemoryFile } from '@/types/domain';
import { useEffect } from 'react';

export function VoiceButton({add,active,setActive,fail}:{
  add:(files:File[])=>Promise<void>; active:boolean; setActive:(v:boolean)=>void; fail:(s:string)=>void;
}) {
  const recorder = useRef<MediaRecorder|null>(null);
  const timer = useRef<number>(0);
  const alive = useRef(true);
  useEffect(()=>{
    alive.current=true;
    return ()=>{
      alive.current=false;
      clearTimeout(timer.current);
      if (recorder.current) {
        recorder.current.onstop=null;
        recorder.current.stream.getTracks().forEach(t=>t.stop());
      }
    };
  },[]);
  async function start(){
    if (active) { if (recorder.current?.state==='recording') recorder.current.stop(); return; }
    setActive(true);
    let stream:MediaStream|undefined;
    try {
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if (!alive.current) {stream.getTracks().forEach(t=>t.stop());return;}
      const source = new MediaRecorder(stream,{audioBitsPerSecond:64000});
      recorder.current=source;
      const chunks:Blob[]=[];
      source.ondataavailable=e=>chunks.push(e.data);
      source.onstop=()=>{
        clearTimeout(timer.current);
        source.stream.getTracks().forEach(t=>t.stop());
        recorder.current=null;
        setActive(false);
        const type=source.mimeType.split(';')[0];
        void add([new File(chunks,'Family voice.'+(type==='audio/mp4'?'m4a':type==='audio/ogg'?'ogg':'webm'),{type})]);
      };
      source.start();
      setActive(true);
      timer.current=window.setTimeout(()=>{if(source.state==='recording')source.stop();},29000);
    } catch {
      stream?.getTracks().forEach(t=>t.stop());
      setActive(false);
      fail('Allow microphone access or attach an existing recording.');
    }
  }
  return <button type="button" onClick={start}>{active?<><Square/> Stop recording</>:<><Mic/>Record up to 29s</>}</button>;
}

const languages = {'hi-IN':'Hindi','en-IN':'English','gu-IN':'Gujarati','mr-IN':'Marathi','ta-IN':'Tamil'};
type Language = keyof typeof languages;
export function StoryTools({text,files,append,live,blocked}:{
  text:string;files:MemoryFile[];append:(s:string)=>void;live:boolean;blocked:boolean;
}) {
  const [lang,choose]=useState<Language>('en-IN');
  const [mode,select]=useState('translate');
  const [clip,pick]=useState('');
  const [consent,agree]=useState(false);
  const [result,show]=useState('');
  const [error,fail]=useState('');
  const [waiting,busy]=useState(false);
  const cache=useRef(new Map<string,string>());
  const audio = files.filter(f=>fileKind(f.type)==='audio');
  const file = audio.find(f=>f.id===clip) ?? audio[0];
  const voice = mode==='transcribe';
  const max = mode==='translate'?1000:8000;
  useEffect(()=>{ agree(false);show('');fail(''); },[mode,lang,text,file?.id]);
  const allowed=voice ? !!file : !!text.trim() && text.length<=max;
  async function run(){
    if (!consent || waiting || !live || !allowed || blocked) return;
    busy(true);fail('');agree(false);
    const key=JSON.stringify([mode,lang,voice?file.id:text]);
    try {
      let output=cache.current.get(key);
      if (!output) {
        const base={operation_id:crypto.randomUUID(),consent_id:crypto.randomUUID(),share_with_sarvam:true as const};
        if (voice) output=(await apnaaApi.transcribe({...base,language:lang,pcm16:await pcm16(await openFile(file))})).transcript;
        else if (mode==='translate') output=(await apnaaApi.translate({...base,target_language_code:lang,text})).translated_text;
        else output=(await apnaaApi.summarize({...base,language:lang,text})).summary;
        cache.current.set(key,output);
      }
      show(output);
    } catch {fail('Couldn’t process this selection. Check the clip length, connection and available credits. You can still save.');}
    finally {busy(false);}
  }
  return <details className="root-ai"><summary><Sparkles/> Optional language tools</summary>
    <fieldset disabled={waiting||blocked}>
      <label>Tool<select value={mode} onChange={e=>select(e.target.value)}>
        <option value="translate">Translate the story</option>
        <option value="transcribe">Transcribe a voice clip</option>
        <option value="summary">Summarise as a short life story</option>
      </select></label>
      <label>{voice?'Spoken language':'Output language'}<select value={lang} onChange={e=>choose(e.target.value as Language)}>
        {Object.entries(languages).map(([code,name])=><option key={code} value={code}>{name}</option>)}
      </select></label>
      {voice && audio.length>0 && <label>Recording<select value={file.id} onChange={e=>pick(e.target.value)}>
        {audio.map((a,i)=><option key={a.id} value={a.id}>{i+1}. {a.name}</option>)}
      </select></label>}
      <p>{!live?'Language tools require a connected account.':voice?'Choose one recording up to 30 seconds.':'Only the Story field is sent. Limit '+max+' characters.'}</p>
      <label className="root-check"><input type="checkbox" checked={consent} disabled={!live||!allowed} onChange={e=>agree(e.target.checked)}/>
        I have permission to send this {voice?'recording':'text'} to Sarvam and use credits for this request.</label>
      <button type="button" disabled={!consent||!live||!allowed} onClick={run}>{waiting?'Working…':'Run with Sarvam'}</button>
      {error && <p role="alert">{error}</p>}
      {result && <><p>{result}</p>
        <button type="button" onClick={()=>append(result)}>Append to story</button>
        {'speechSynthesis' in window && <button type="button" onClick={()=>{
          const local=speechSynthesis.getVoices().find(v=>v.localService && v.lang.split('-')[0]===lang.split('-')[0]);
          if (!local) return fail('This device has no offline voice for that language.');
          const utterance=new SpeechSynthesisUtterance(result);
          utterance.voice=local;utterance.lang=lang;speechSynthesis.speak(utterance);
        }}><Volume2/>Read on device</button>}
      </>}
    </fieldset>
  </details>;
}
