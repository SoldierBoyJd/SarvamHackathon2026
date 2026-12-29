import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { DemoConversation, initialLine } from './demoConversation';
import { Mic, Headphones, ArrowRight, AudioLines, Pause, Play, RotateCcw } from 'lucide-react';
import dialogue from './dialogue.json';
import levels from './levels.json';
import { FamilyAvatar } from './FamilyAvatar';
import './demoCall.css';

const script = Object.entries(dialogue);
const names: Record<string,string> = {
  'member-aaji':'Aaji', 'member-aai':'Aai', 'member-diya':'Diya',
  'member-aarav':'Aarav', 'member-baba':'Baba', 'member-rohan':'Rohan',
};
type Props = {
  peers?:string[]; video:boolean; muted:boolean; mini:boolean; translated:boolean;
  notice:string; children:ReactNode;
};

export default function DemoCall(props:Props) {
  const name = names[props.peers?.[0] ?? ''] ?? 'Aaji';
  const feminine = ['Aaji','Aai','Diya'].includes(name);
  const [mode,choose] = useState<'choose'|'interactive'|'guided'>('choose');
  const [line,show] = useState(initialLine);
  const [message,setMessage] = useState('');
  const conversation = useRef<DemoConversation|null>(null);
  const guided = (reason:string) => {
    conversation.current?.close();
    conversation.current = null;
    setMessage(reason);
    choose('guided');
  };
  const start = () => {
    if (conversation.current) return;
    try {
      const call = new DemoConversation(name,feminine,props.translated,show,guided);
      conversation.current = call;
      choose('interactive');
      call.setBlocked(props.muted || props.mini || document.hidden);
      void call.start();
    } catch { guided('Live audio unavailable. Continuing with the guided call.'); }
  };
  useLayoutEffect(()=>()=>conversation.current?.close(),[]);
  useLayoutEffect(()=>{
    const change = ()=>conversation.current?.setBlocked(props.muted || props.mini || document.hidden);
    change();
    document.addEventListener('visibilitychange',change);
    return ()=>document.removeEventListener('visibilitychange',change);
  },[props.muted,props.mini]);
  useEffect(()=>conversation.current?.translate(props.translated),[props.translated]);
  if (mode==='guided') return <GuidedCall {...props} notice={props.notice || message}/>;
  const playing = line.phase==='speaking';
  const finished = line.phase==='done';
  const status = {
    starting:'Connecting…', thinking:name+' is thinking…', translating:'Preparing audio…',
    listening:'Your turn · Speak naturally', hearing:'Listening…', speaking:name+' is speaking',
    done:line.turn===5?'Five replies complete · Mic off':'30s of inactivity · Mic off',
  }[line.phase];
  return <section className="demo-call" hidden={props.mini} aria-label="Demo conversation">
    <div className="demo-visual">
      {props.video ? <FamilyAvatar name={name} feminine={feminine} audio={conversation}
        levels={line.levels} speaking={playing && !props.mini} mood={line.mood} phase={line.phase}/> :
        <div className="call-person"><span>{name[0]}</span><strong>{name}</strong><small>Simulated voice call</small></div>}
      {props.children}
    </div>
    <div className="demo-script">
      {props.notice && <p role="status" className="demo-warning">{props.notice}</p>}
      {mode==='choose' ? <div className="demo-transcript demo-choice">
        <h2>Talk with {name}</h2>
        <p>Speak for up to 10 seconds at a time. Get 5 AI replies per call, twice a day.</p>
        <p className="demo-original">Interactive mode sends your speech and recent conversation to Sarvam AI.
          Your mic turns off after 30 seconds of inactivity. Keep it fictional.</p>
        <button onClick={start}><Mic size={18}/> Allow mic & start AI call</button>
        <button onClick={()=>guided('')}><Headphones size={18}/> Guided call · No mic</button>
      </div> : <div className="demo-transcript demo-interactive">
        <div className="demo-speaker"><AudioLines size={17}/>
          <strong role="status">{props.muted && !finished?'Sound and mic muted':status}</strong>
          <span>AI · {line.turn}/5</span>
        </div>
        {line.heard && <p className="demo-original demo-heard">You · {line.heard}</p>}
        <div aria-live="polite">
          <p lang="mr" className={props.translated && line.en?'demo-original':''}>{line.mr}</p>
          {props.translated && line.en && <p lang="en">{line.en}</p>}
        </div>
        <div className="demo-playback">
          <small>{finished?'Conversation ended':line.turn===5 || props.muted?'Mic off':'Mic on · 10s per turn'}</small>
          <button onClick={()=>guided('')}>Guided call <ArrowRight size={15}/></button>
        </div>
      </div>}
    </div>
  </section>;
}

function GuidedCall({ peers=[], video, muted, mini, translated, notice, children }:Props) {
  const [index,select] = useState(0);
  const [repeat,replay] = useState(0);
  const [state,setState] = useState<'loading'|'playing'|'paused'|'blocked'|'error'|'ended'>('loading');
  const audio = useRef<HTMLAudioElement>(null);
  const [slug,line] = script[index];
  const name = names[peers[index % (peers.length || 1)]] ?? 'Aaji';
  const feminine = ['Aaji','Aai','Diya'].includes(name);
  const key = [slug, feminine?'ritu':'shubh', translated?'en':'mr'].join('-');
  const last = index === script.length-1;
  const playing = state === 'playing';

  // Reuse one media element so a tap to enable sound also unlocks later lines.
  useEffect(() => {
    const player = audio.current!;
    let alive = true;
    let advance:number | undefined;
    setState('loading');
    player.onplaying = () => setState('playing');
    player.onerror = () => setState('error');
    player.onpause = () => { if (!player.ended) setState('paused'); };
    player.onended = () => {
      setState('ended');
      if (!last) advance = window.setTimeout(() => select(index+1),1800);
    };
    player.src = '/demo-calls/'+key+'.mp3';
    void player.play().catch(error => {
      if (alive) setState(error.name === 'NotAllowedError' ? 'blocked' : 'error');
    });
    return () => {
      alive = false;
      clearTimeout(advance);
      player.onplaying = player.onended = player.onpause = player.onerror = null;
      player.pause();
    };
  }, [key,repeat,index,last]);

  const control = () => {
    const player = audio.current!;
    if (playing) player.pause();
    else if (state==='error' || state==='ended') replay(n=>n+1);
    else void player.play().catch(()=>setState('error'));
  };
  const action = {playing:'Pause',loading:'Play',paused:'Resume',blocked:'Tap to hear',ended:'Replay',error:'Retry audio'}[state];
  return <section className="demo-call" hidden={mini} aria-label="Simulated conversation">
    <audio ref={audio} muted={muted} playsInline hidden/>
    <div className="demo-visual">
      {video ? <FamilyAvatar name={name} feminine={feminine} audio={audio}
        levels={levels[key as keyof typeof levels]} speaking={playing && !mini}/> :
        <div className="call-person"><span>{name[0]}</span><strong>{name}</strong>
          <small>Simulated voice call</small></div>}
      {children}
    </div>
    <div className="demo-script">
      {notice && <p role="status" className="demo-warning">{notice}</p>}
      <div className="demo-transcript">
        <div className="demo-speaker">
          <AudioLines size={17}/><strong>{name}</strong>
          <span>{translated?'Marathi → English':'Marathi'}</span>
          <span>Sarvam AI</span>
        </div>
        <div aria-live="polite" aria-atomic="true">
          <p lang="mr" className={translated?'demo-original':''}>{line.mr}</p>
          {translated && <p lang="en">{line.en}</p>}
        </div>
        <div className="demo-playback">
          <button type="button" onClick={control}>
            {playing?<Pause size={15}/>:state==='ended'?<RotateCcw size={15}/>:<Play size={15}/>}{action}
          </button>
          <span aria-label={'Line '+(index+1)+' of '+script.length}>
            {script.map(([id],i)=><i key={id} className={i===index?'current':''}/>)}
          </span>
          <button type="button" onClick={()=>select(last?0:index+1)}>
            {last?<>Start over <RotateCcw size={15}/></>:<>Next line <ArrowRight size={15}/></>}
          </button>
        </div>
      </div>
    </div>
  </section>;
}
