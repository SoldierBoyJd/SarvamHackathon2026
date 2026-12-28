import { useEffect, useRef, useState } from 'react';
import { Languages, Volume2 } from 'lucide-react';
import { ApiError, apnaaApi } from '@/services/apnaaApi';
import { pcm16 } from './pcm16';
import './translation.css';

export const languages: Record<string, string> = {
  'en-IN': 'English', 'hi-IN': 'Hindi', 'gu-IN': 'Gujarati', 'mr-IN': 'Marathi',
  'bn-IN': 'Bengali', 'kn-IN': 'Kannada', 'ml-IN': 'Malayalam', 'od-IN': 'Odia',
  'pa-IN': 'Punjabi', 'ta-IN': 'Tamil', 'te-IN': 'Telugu',
};

export function choices(target: string, spoken: boolean) {
  return {
    share_with_sarvam: true as const, operation_id: crypto.randomUUID(),
    consent_id: crypto.randomUUID(), target, spoken,
  };
}

export function translationError(code?: string) {
  if (code === 'ai_disabled') return 'Translation is not enabled on this server.';
  if (code === 'rate_limit') return 'Too many requests. Wait a minute and try again.';
  if (code === 'budget' || code === 'operation_limit') return 'The translation spending limit was reached.';
  if (code === 'speech_limit') return 'The speech limit was reached. Try shorter phrases.';
  if (code === 'call_closed') return 'This participant is no longer available.';
  return 'Translation is unavailable right now. Try again in a moment.';
}

export function TranslationOptions({target, setTarget, spoken, setSpoken}: {
  target: string; setTarget: (value: string) => void;
  spoken: boolean; setSpoken: (value: boolean) => void;
}) {
  return <>
    <label>Translate to
      <select value={target} onChange={e => setTarget(e.target.value)}>
        {Object.entries(languages).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
      </select>
    </label>
    <label className="translation-speak">
      <input type="checkbox" checked={spoken} onChange={e => setSpoken(e.target.checked)} />
      Include translated audio
    </label>
  </>;
}

// Never fall back to another cloud service when the configured voice is unavailable.
export function localVoice(target: string) {
  return window.speechSynthesis?.getVoices().find(v =>
    v.localService && v.lang.split(/[-_]/)[0] === target.split('-')[0]);
}

export function speakLocal(text: string, target: string) {
  const voice = localVoice(target);
  if (!voice) return false;
  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = voice.lang;
  speech.voice = voice;
  window.speechSynthesis.speak(speech);
  return true;
}

export function VoiceTranslation({ url }: { url: string }) {
  const [open, show] = useState(false);
  const [target, setTarget] = useState('en-IN');
  const [spoken, setSpoken] = useState(true);
  const [result, setResult] = useState<{text: string; audio: string | null}>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const speaking = useRef(false);
  function stop() {
    pending.current?.abort();
    if (speaking.current) window.speechSynthesis?.cancel();
    speaking.current = false;
  }
  useEffect(() => () => stop(), []);
  async function translate() {
    if (busy) return;
    stop();
    const controller = pending.current = new AbortController();
    setBusy(true);
    setError('');
    try {
      if (!url.startsWith('data:audio/')) throw new Error();
      const clip = await (await fetch(url, {signal: controller.signal})).blob();
      const samples = await pcm16(clip);
      if (controller.signal.aborted) return;
      const data = await apnaaApi.translateVoice({...choices(target, spoken), pcm16: samples}, controller.signal);
      if (!controller.signal.aborted) {
        if (data.text) setResult(data);
        else setError('No speech was detected in this note.');
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof ApiError ? translationError(e.message) :
        'Couldn’t translate this note. Check your connection and use audio up to 30 seconds long.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return <div className="voice-translation">
    <button type="button" aria-expanded={open} onClick={() => {
      if (open) { stop(); setBusy(false); }
      show(!open);
    }}><Languages size={16}/>{open ? 'Close translation' : 'Translate voice note'}</button>
    {open && <div className="translation-options">
      {result ? <>
        <strong>{languages[target]}</strong>
        <p lang={target} dir="auto">{result.text}</p>
        {spoken && (result.audio ? <audio aria-label="Translated voice note" controls src={'data:audio/mpeg;base64,' + result.audio} />
          : localVoice(target) ? <button onClick={() => { stop(); speaking.current = speakLocal(result.text, target); }}>
            <Volume2 size={16}/> Play on this device</button> : <small>Translated audio is unavailable. You can still read the translation.</small>)}
        <button type="button" onClick={() => { stop(); setResult(undefined); }}>Change language</button>
      </> : busy ? <p role="status">Translating…</p> : <>
        <TranslationOptions {...{target, setTarget, spoken, setSpoken}} />
        <small>Only this note will be shared with Sarvam. Get the sender’s permission first.</small>
        {error && <p role="alert">{error}</p>}
        <button type="button" className="translation-start" onClick={translate}>Translate this note</button>
      </>}
    </div>}
  </div>;
}
