import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Expand, Languages, Maximize2, Mic, MicOff, Minimize2, MonitorUp, Phone, PhoneOff,
  ScreenShareOff, Settings2, SwitchCamera, Video, VideoOff, Volume2, VolumeX, WifiOff, X } from 'lucide-react';
import { useCallStore } from './callStore';
import { LiveTranslation } from '@/features/translation/LiveTranslation';
import type { Remote } from './CallTransport';
import './calls.css';

const DemoCall = lazy(() => import('@/demo/DemoCall'));

function clock(seconds:number) {
  return [Math.floor(seconds / 60),seconds % 60].map(n => String(n).padStart(2,'0')).join(':');
}
function initials(name:string) {
  return name.trim().split(/\s+/).slice(0,2).map(word => word[0]).join('').toUpperCase();
}

function useRing(status?:string) {
  useEffect(() => {
    if ((status !== 'incoming' && status !== 'outgoing') || !window.AudioContext) return;
    const context = new AudioContext();
    const ring = () => {
      if (context.state !== 'running') return;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime;
      oscillator.frequency.value = status === 'incoming' ? 680 : 440;
      gain.gain.setValueAtTime(0,start);
      gain.gain.linearRampToValueAtTime(.048,start + .04);
      gain.gain.exponentialRampToValueAtTime(.0001,start + .95);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start); oscillator.stop(start + 1);
    };
    void context.resume().then(ring).catch(() => undefined);
    const timer = window.setInterval(ring,3000);
    return () => { clearInterval(timer); void context.close(); };
  },[status]);
}

function Picture({stream,mirror=false}:{stream:MediaStream;mirror?:boolean}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current!;
    video.srcObject = stream;
    const play = () => { void video.play().catch(() => undefined); };
    play();
    stream.addEventListener('addtrack', play);
    // Resume playback when a video track un-mutes after a network hiccup.
    stream.getVideoTracks().forEach(t => { t.addEventListener('unmute', play); });
    const onAddTrack = (e: MediaStreamTrackEvent) => {
      if (e.track.kind === 'video') e.track.addEventListener('unmute', play);
    };
    stream.addEventListener('addtrack', onAddTrack as EventListener);
    return () => {
      stream.removeEventListener('addtrack', play);
      stream.removeEventListener('addtrack', onAddTrack as EventListener);
      stream.getVideoTracks().forEach(t => { t.removeEventListener('unmute', play); });
      video.srcObject = null;
    };
  },[stream]);
  return <video ref={ref} muted playsInline autoPlay className={mirror?'mirror':''}/>;
}

// Keep audio attached through resizing, pinning and camera changes. Some browsers
// require a fresh gesture to play sound after a delayed answer.
function Sound({stream,name,sink}:{stream:MediaStream;name:string;sink:string}) {
  const ref = useRef<HTMLAudioElement>(null);
  const [blocked,setBlocked] = useState(false);
  const [outputError,setOutputError] = useState(false);
  const changedSink = useRef(false);
  useEffect(() => {
    const audio = ref.current!;
    audio.srcObject = stream;
    const play = () => { void audio.play().then(() => setBlocked(false)).catch(() => {
      if (audio.srcObject === stream && stream.getAudioTracks().length) setBlocked(true);
    }); };
    // Listen for new tracks (e.g. audio track arriving after video is established).
    stream.addEventListener('addtrack', play);
    // Listen for tracks becoming active after being muted at the network layer.
    stream.getAudioTracks().forEach(t => { t.addEventListener('unmute', play); });
    // Try playing immediately — if no audio tracks yet, the browser will play once they arrive.
    play();
    return () => {
      stream.removeEventListener('addtrack',play);
      stream.getAudioTracks().forEach(t => { t.removeEventListener('unmute', play); });
      audio.srcObject = null;
    };
  },[stream]);
  useEffect(() => {
    if (!sink && !changedSink.current) return;
    changedSink.current = true;
    const audio = ref.current!;
    if (audio.setSinkId) void audio.setSinkId(sink).then(() => setOutputError(false)).catch(() => setOutputError(true));
  },[sink]);
  return <><audio ref={ref} autoPlay playsInline hidden onPlaying={() => setBlocked(false)}/>
    {blocked && <button className="call-unlock" onClick={() => void ref.current?.play().catch(() => setBlocked(true))}><Volume2/> Hear {name}</button>}
    {outputError && <small>Couldn’t switch speaker. Check your audio output.</small>}</>;
}

function Tile({name,peer,status,pin,pinned}:{name:string;peer?:Remote;status:string;pin:()=>void;pinned:boolean}) {
  const show = Boolean(peer?.connected && peer.video && peer.stream.getVideoTracks().length > 0);
  return <button className={'call-tile' + (peer?.sharing ? ' presenting':'') + (pinned?' pinned':'')}
    onClick={pin} aria-label={(pinned?'Unpin ':'Enlarge ') + name}>
    {show && peer ? <Picture stream={peer.stream}/> :
      <div className="call-person"><span>{initials(name)}</span><strong>{name}</strong>
        <small>{peer?.connected ? peer.muted?'Muted':'Voice only':status}</small></div>}
    <span className="call-badge">{peer?.muted && <MicOff size={14}/>}
      {peer?.weak && <WifiOff size={14}/>} {peer?.sharing ? name + ' is presenting' : name}</span>
    <Expand className="call-pin" size={18}/>
  </button>;
}

function Action({name,icon,click,tone='',disabled=false}:{name:string;icon:ReactNode;click:()=>void;tone?:string;disabled?:boolean}) {
  return <button className={'call-action ' + tone} aria-label={name} onClick={click} disabled={disabled}>
    <span>{icon}</span><small>{name}</small>
  </button>;
}

export function CallOverlay() {
  const call = useCallStore();
  const {session,isMinimized:mini,local,peers} = call;
  const dialog = useRef<HTMLDialogElement>(null);
  const [elapsed,tick] = useState(0);
  const [pinned,pin] = useState('');
  const [settings,configure] = useState(false);
  const [translation,translate] = useState(false);
  const [devices,list] = useState<MediaDeviceInfo[]>([]);
  const [sink,output] = useState('');
  const status = session?.status;
  const started = session?.startedAt;
  const open = !!session;
  useRing(status);
  useEffect(() => {
    const leave = () => {
      const state = useCallStore.getState();
      if (state.session?.demo) state.endCall();
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, []);
  useEffect(() => { if (status !== 'active' || (mini && !session?.demo)) translate(false); }, [status, mini, session?.id, session?.demo]);
  useLayoutEffect(() => {
    if (!open) return;
    const modal = dialog.current!;
    if (mini) modal.show(); else modal.showModal();
    return () => modal.close();
  },[open,mini]);
  useEffect(() => {
    if (!open) { pin(''); configure(false); output(''); list([]); }
    if (!started) { tick(0); return; }
    const update = () => tick(Math.floor((Date.now() - started)/1000));
    update();
    const interval = window.setInterval(update,1000);
    return () => clearInterval(interval);
  },[started,open]);
  useEffect(() => {
    if (session?.demo || !local || !navigator.mediaDevices?.enumerateDevices) return;
    let disposed = false;
    const load = () => void navigator.mediaDevices.enumerateDevices().then(d => {
      if (!disposed) list(d.filter(item => item.deviceId));
    }).catch(() => undefined);
    load();
    navigator.mediaDevices.addEventListener('devicechange',load);
    return () => { disposed = true; navigator.mediaDevices.removeEventListener('devicechange',load); };
  },[local,session?.demo]);
  if (!session) return null;
  const incoming = status === 'incoming';
  const media = !!local || session.demo;
  const video = local?.getVideoTracks()[0];
  const active = status === 'active';
  const label = {
    preparing:'Checking devices…',incoming:'Incoming ' + session.mode + ' call',
    outgoing:'Ringing…',connecting:'Connecting…',reconnecting:'Reconnecting…',active:clock(elapsed),
  }[session.status];
  const people = session.people.filter(p => p.state === 'joined' || p.state === 'incoming');
  const focus = people.some(p => p.id === pinned) ? pinned : '';
  const display = focus ? people.filter(p => p.id === focus) : people;
  const cameras = devices.filter(d => d.kind === 'videoinput');
  const flip = () => {
    const index = cameras.findIndex(d => d.deviceId === video?.getSettings().deviceId);
    call.switchDevice('video',cameras.length > 1 ? cameras[(index + 1) % cameras.length].deviceId : undefined);
  };
  const mute = <Action name={call.muted?'Unmute':'Mute'} icon={session.demo
    ? (call.muted?<VolumeX/>:<Volume2/>) : (call.muted?<MicOff/>:<Mic/>)}
    click={call.toggleMute} tone={call.muted?'off':''}/>;
  const hangup = <Action name={incoming?'Decline':'End call'} icon={<PhoneOff/>} click={call.endCall} tone="hangup"/>;
  return createPortal(<dialog className={'call-room' + (mini?' compact':'')} ref={dialog}
    aria-label={'Call with ' + session.title} onCancel={e => {
      e.preventDefault();
      if (translation) translate(false);
      else if (settings) configure(false);
      else if (focus) pin('');
      else if (!incoming && !mini) call.toggleMinimize();
    }}>
    <div className="call-sound">
      {Object.entries(peers).map(([id,peer]) => <Sound key={id} stream={peer.stream} sink={sink}
        name={session.people.find(p => p.id === id)?.name || 'family'}/>)}
    </div>
    <header>
      <div><strong>{session.title}</strong>
        <small>{session.demo?'Demo · ':''}{call.video || session.mode === 'video' ?'Video':'Voice'} · {label}</small>
      </div>
      {!mini && active && <button className="translate-call" aria-pressed={translation}
        onClick={() => { configure(false); translate(!translation); }}>
        <Languages size={18}/> Translate
      </button>}
      {!incoming && <button className="call-round" aria-label={mini?'Expand call':'Minimize call'} onClick={() => {
        configure(false); call.toggleMinimize();
      }}>{mini?<Maximize2/>:<Minimize2/>}</button>}
    </header>
    {session.demo && active && <Suspense fallback={mini?null:<div className="call-stage" role="status">Loading conversation…</div>}>
      <DemoCall video={session.mode==='video'} peers={session.demoPeers}
        mini={mini} muted={call.muted} translated={translation} notice={call.notice}>
        {local && video && call.video && <div className="call-preview">
          <Picture stream={local} mirror={video.getSettings().facingMode !== 'environment'}/>
          <small>Only you</small>
        </div>}
      </DemoCall>
    </Suspense>}
    {!mini && !(session.demo && active) && <>
      <section className="call-stage">
        {started || status === 'connecting' ?
          <div className="call-grid" data-count={display.length}>
            {display.map(p => <Tile name={p.name} key={p.id} peer={peers[p.id]} pinned={focus === p.id}
              pin={() => pin(focus ? '' : p.id)} status={p.state === 'incoming'?'Ringing…':started?'Reconnecting…':'Connecting…'}/>)}
            {!display.length && <div className="call-person"><span>{initials(session.title)}</span>
              <strong>{session.title}</strong><small>{session.demo?'Demo call':'Waiting for family'}</small></div>}
          </div> :
          <div className="call-person calling">
            <span>{initials(session.title)}</span><strong>{session.title}</strong><small role="status">{label}</small>
            {people.length > 1 && <small>{people.map(p => p.name).join(', ')}</small>}
          </div>}
        {local && video && <div className={'call-preview' + (call.sharing?' presenting':'')}>
          <Picture stream={local} mirror={!call.sharing && video.getSettings().facingMode !== 'environment'}/>
          <small>{call.sharing?'Your screen':'You'} {call.muted?'· Muted':''}</small>
        </div>}
        {settings && <aside className="call-devices">
          <div><strong>Call devices</strong><button className="call-round" aria-label="Close devices" onClick={() => configure(false)}><X/></button></div>
          {(['audioinput','videoinput','audiooutput'] as const).map(kind => {
            const names = {audioinput:'Microphone',videoinput:'Camera',audiooutput:'Speaker'};
            const items = devices.filter(d => d.kind === kind);
            if (kind === 'audiooutput' && !HTMLMediaElement.prototype.setSinkId) return null;
            const selected = kind === 'audiooutput' ? sink :
              (kind === 'videoinput' ? video : local?.getAudioTracks()[0])?.getSettings().deviceId ?? '';
            return <label key={kind}>{names[kind]}<select value={selected} disabled={!items.length || call.switching || (kind==='videoinput' && call.sharing)}
              onChange={event => {
                const value = event.target.value;
                if (kind === 'audiooutput') output(value);
                else if (value) call.switchDevice(kind === 'videoinput'?'video':'audio',value);
              }}>
              <option value="" disabled={kind!=='audiooutput'}>{kind === 'audiooutput'?'System default':'Choose device'}</option>
              {items.map((d,i) => <option key={d.deviceId} value={d.deviceId}>{d.label || names[kind] + ' ' + (i+1)}</option>)}
            </select></label>;
          })}
          <small>If the speaker selector is unavailable, use your device’s audio controls.</small>
        </aside>}
      </section>
      {active && !session.demo && translation && <LiveTranslation key={session.id} id={session.id}
        people={people} peers={peers} close={() => translate(false)} />}
      {call.notice && <p className="call-notice" role="status">{call.notice}</p>}
      {Object.values(peers).some(p => p.weak) && <p className="call-notice">Weak connection · Try turning off video</p>}
    </>}
    <footer>
      {incoming ? <>{hangup}
        {session.mode === 'video' && <Action name="Audio only" icon={<Mic/>} click={() => call.acceptIncomingCall(true)}/>}
        <Action name="Answer" icon={session.mode === 'video'?<Video/>:<Phone/>} click={() => call.acceptIncomingCall()} tone="answer"/>
      </> : <>
        {media && mute}
        {!mini && media && <>
          {!call.sharing && (!session.demo || (active && session.mode === 'video')) && <Action name={call.video?'Camera off':'Camera on'} disabled={call.switching}
            click={call.toggleCamera} icon={call.video?<Video/>:<VideoOff/>} tone={!call.video?'off':''}/>}
          {!session.demo && video && !call.sharing && (cameras.length > 1 || !!video.getSettings().facingMode) &&
            <Action name="Flip" click={flip} icon={<SwitchCamera/>} disabled={call.switching}/>}
          {!session.demo && typeof navigator.mediaDevices?.getDisplayMedia === 'function' && (active || call.sharing) &&
            <Action name={call.sharing?'Stop share':'Share'} click={call.shareScreen} disabled={call.switching}
              icon={call.sharing?<ScreenShareOff/>:<MonitorUp/>} tone={call.sharing?'off':''}/>}
          {!session.demo && local && <Action name="Devices" click={() => configure(!settings)} icon={devices.length?<Settings2/>:<Camera/>}/>}
        </>}
        {hangup}
      </>}
    </footer>
  </dialog>,document.body);
}
