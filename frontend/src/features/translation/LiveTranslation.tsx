import { useEffect, useRef, useState } from 'react';
import { Languages, X } from 'lucide-react';
import type { Remote } from '@/features/calls/CallTransport';
import { choices, languages, speakLocal, translationError, TranslationOptions } from './VoiceTranslation';

export function LiveTranslation({ id, people, peers, close }: {
  id: string; people: {id: string; name: string}[]; peers: Record<string, Remote>; close: () => void;
}) {
  const connected = people.filter(p => peers[p.id]?.connected);
  const [selected, select] = useState(connected[0]?.id ?? '');
  const speaker = connected.find(p => p.id === selected);
  const stream = speaker && peers[speaker.id].stream;
  const [target, setTarget] = useState('en-IN');
  const [spoken, setSpoken] = useState(false);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState('');
  const [caption, setCaption] = useState('');
  const [error, setError] = useState('');
  const cleanup = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    setRunning(false);
    return () => cleanup.current?.();
  }, [stream, id]);

  async function start() {
    const track = stream?.getAudioTracks().find(t => t.readyState === 'live');
    if (!track || cleanup.current) return;
    setError('');
    setCaption('');
    setMessage('Connecting to Sarvam…');
    setRunning(true);
    let context: AudioContext | undefined;
    let ws: WebSocket | undefined;
    let node: AudioWorkletNode | undefined;
    let stopped = false;
    let local = false;
    let playback = Promise.resolve();
    let nextStart = 0;
    let latest = '';
    const timer = setTimeout(() => fail(), 14500);
    function stop() {
      stopped = true;
      clearTimeout(timer);
      cleanup.current = undefined;
      track?.removeEventListener('ended', ended);
      if (node) { node.port.onmessage = null; node.disconnect(); }
      ws?.close();
      if (local) window.speechSynthesis?.cancel();
      if (context) void context.close();
    }
    function fail(code?: string) {
      if (stopped) return;
      stop();
      setError(translationError(code));
      setRunning(false);
    }
    function ended() { fail('call_closed'); }
    cleanup.current = stop;
    track.addEventListener('ended', ended);
    try {
      const ctx = context = new AudioContext();
      await ctx.resume();
      if (stopped) return;
      await ctx.audioWorklet.addModule('/translation-pcm.js');
      if (stopped) return;
      const source = ctx.createMediaStreamSource(new MediaStream([track]));
      const processor = node = new AudioWorkletNode(ctx, 'translation-pcm', {
        channelCount: 1, channelCountMode: 'explicit',
      });
      const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = ws = new WebSocket(scheme + '//' + location.host +
        '/api/v1/ai/calls/' + encodeURIComponent(id) + '/translate');
      socket.onopen = () => {
        if (!stopped) socket.send(JSON.stringify({...choices(target, spoken), speaker: selected}));
      };
      socket.onerror = socket.onclose = () => fail();
      socket.onmessage = event => {
        if (stopped) return;
        const data = JSON.parse(event.data);
        if (data.type === 'error') return fail(data.error);
        if (data.type === 'ready') {
          clearTimeout(timer);
          setMessage('Listening for speech…');
          processor.port.onmessage = ({data: pcm}) => {
            if (stopped || socket.readyState !== WebSocket.OPEN) return;
            if (socket.bufferedAmount > 64000) return fail();
            socket.send(pcm);
          };
          source.connect(processor).connect(ctx.destination);
        }
        if (data.type === 'caption') {
          latest = data.text;
          setCaption(latest);
        }
        if (data.type === 'voice' && spoken) {
          if (!data.audio) {
            if (speakLocal(latest, target)) local = true;
            else setError('Translated audio unavailable. Captions are still on.');
            return;
          }
          playback = playback.then(async () => {
            if (stopped) return;
            const bytes = Uint8Array.from(atob(data.audio), c => c.charCodeAt(0));
            const buffer = await ctx.decodeAudioData(bytes.buffer);
            if (stopped || nextStart - ctx.currentTime > 6) return;
            const sound = ctx.createBufferSource();
            sound.buffer = buffer;
            sound.connect(ctx.destination);
            nextStart = Math.max(nextStart, ctx.currentTime);
            sound.start(nextStart);
            nextStart += buffer.duration;
          }).catch(() => { if (!stopped) setError('Couldn’t play translated audio. Captions are still on.'); });
        }
      };
    } catch { fail(); }
  }

  return <section className="call-translation" aria-label="Live translation">
    {running ? <>
      <div className="translation-line">
        <strong><Languages size={16} /> {speaker?.name} · {languages[target]}</strong>
        <button type="button" onClick={() => { cleanup.current?.(); close(); }}>Stop translation</button>
      </div>
      <p role="status" dir="auto" lang={caption ? target : undefined}>{caption || message}</p>
    </> : <div className="translation-options">
      <div className="translation-line"><strong>Live translation</strong>
        <button aria-label="Close translation" onClick={close}><X size={19}/></button></div>
      {(connected.length > 1 || !speaker) && <label>Translate speech from
        <select value={selected} onChange={e => select(e.target.value)}>
          {!speaker && <option value="">Select a participant</option>}
          {connected.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>}
      <TranslationOptions {...{target, setTarget, spoken, setSpoken}}/>
      <small>Get {speaker?.name || 'the speaker'}’s permission before sharing their audio with Sarvam.
        Only you receive the translation. It stops when you minimize or end this call.</small>
      <button type="button" className="translation-start" disabled={!stream?.getAudioTracks().length} onClick={start}>
        Start translation
      </button>
    </div>}
    {error && <small role="alert">{error}</small>}
  </section>;
}
