import { RoomIntro } from '@/components/scene/RoomIntro';
import React from 'react';
import { Bot, Languages, FileText, Mic, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { apnaaApi, isLiveSession } from '@/services/apnaaApi';

type AITool = 'translate' | 'transcribe' | 'summarize';

const SAMPLE_INPUTS: Record<AITool, { label: string; sample: string; result: string }> = {
  translate: {
    label: 'Translate across family languages (Marathi → English)',
    sample: 'बाळ, मी आज बागेतली जास्वंदीची फुले देवाला वाहिली. तुझी खूप आठवण आली.',
    result:
      '“Dear, today I offered the hibiscus flowers from the garden in prayer. I missed you very much.”',
  },
  transcribe: {
    label: 'Transcribe Aaji’s voice story (0:48)',
    sample: 'Voice recording: "Morning terrace walk & story about 1984 monsoon"',
    result:
      'Transcript: “It rained for four days without stopping in July 1984. Your Baba sat on the verandah steps making paper boats out of old arithmetic notebooks…”',
  },
  summarize: {
    label: 'Summarize a long family thread',
    sample: '32 messages in The Kitchen Table from Dec 18 – Dec 25',
    result:
      'Summary: Diya is arriving on Jan 2; Aaji saved the mango pickle jar; everyone agreed to gather on Jan 4 at 7:00 PM IST for Aaji’s 78th birthday.',
  },
};

async function pcm16(file: File) {
  if (file.size > 12 * 1024 * 1024) throw new Error('Choose an audio file smaller than 12 MB.');
  const decoder = new OfflineAudioContext(1, 1, 16000);
  const audio = await decoder.decodeAudioData(await file.arrayBuffer());
  if (audio.duration > 30) throw new Error('Choose a recording up to 30 seconds long.');
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
  const bytes = new Uint8Array(audio.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < audio.length; i++) {
    const sample = channels.reduce((sum, channel) => sum + channel[i], 0) / channels.length;
    view.setInt16(i * 2, Math.round(Math.min(1, Math.max(-1, sample)) * 32767), true);
  }
  let data = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    data += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(data);
}

export const AICompanionPage: React.FC = () => {
  const [selectedTool, setSelectedTool] = React.useState<AITool>('translate');
  const [consentGranted, setConsentGranted] = React.useState(false);
  const [output, setOutput] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [liveError, setLiveError] = React.useState('');

  const current = SAMPLE_INPUTS[selectedTool];
  const live = isLiveSession();
  const [text, setText] = React.useState('');
  const [audio, setAudio] = React.useState<File>();
  const [language, setLanguage] = React.useState<'en-IN' | 'mr-IN' | 'hi-IN' | 'gu-IN' | 'ta-IN'>('en-IN');
  const missing = live && (selectedTool === 'transcribe' ? !audio : !text.trim());
  function resetConsent() {
    setConsentGranted(false);
    setOutput(null);
    setLiveError('');
  }

  const handleRunAI = async () => {
    if (missing || !consentGranted || busy) return;
    setLiveError('');
    if (!isLiveSession()) {
      setOutput(current.result);
      return;
    }
    setBusy(true);
    try {
      const base = {
        operation_id: crypto.randomUUID(),
        consent_id: crypto.randomUUID(),
        share_with_sarvam: true as const,
      };
      if (selectedTool === 'translate') {
        const res = await apnaaApi.translate({
          ...base,
          target_language_code: language,
          text: text.trim(),
        });
        setOutput(res.translated_text);
      } else if (selectedTool === 'summarize') {
        const res = await apnaaApi.summarize({
          ...base,
          language,
          text: text.trim(),
        });
        setOutput(res.summary);
      } else {
        if (!audio) return;
        const res = await apnaaApi.transcribe({ ...base, language, pcm16: await pcm16(audio) });
        setOutput(res.transcript);
      }
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : 'AI request failed');
    } finally {
      setBusy(false);
      setConsentGranted(false);
    }
  };

  return (
    <div className="animate-calm-enter mx-auto max-w-4xl px-4 py-4 sm:px-6 lg:px-10 lg:py-6">
      <RoomIntro caption="Optional tools" title={<>AI <em>Companion</em></>}
        description="You choose what to share. Only a message, voice note or memory you explicitly approve will be sent to an external AI provider." />

      {/* Tool Selector */}
      <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => {
            if (busy) return;
            setText(''); setAudio(undefined); setLiveError('');
            setSelectedTool('translate');
            setOutput(null);
            setConsentGranted(false);
          }}
          className={`flex cursor-pointer items-center gap-3 rounded-[var(--radius-md)] border p-4 text-left backdrop-blur-md transition-colors ${
            selectedTool === 'translate'
              ? 'border-[#e1bb9b] bg-[rgba(112,70,45,0.82)] text-[var(--room-text)]'
              : 'border-[var(--room-muted)]/18 bg-[var(--room-panel)]/72 text-[var(--room-text)] hover:bg-[rgba(112,62,32,0.85)]'
          }`}
        >
          <Languages className="h-5 w-5 shrink-0 text-[#ebcbae]" />
          <div>
            <p className="text-sm font-semibold">Translate</p>
            <p className="text-xs text-[var(--room-muted)]/75">Bridge languages</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            if (busy) return;
            setText(''); setAudio(undefined); setLiveError('');
            setSelectedTool('transcribe');
            setOutput(null);
            setConsentGranted(false);
          }}
          className={`flex cursor-pointer items-center gap-3 rounded-[var(--radius-md)] border p-4 text-left backdrop-blur-md transition-colors ${
            selectedTool === 'transcribe'
              ? 'border-[#e1bb9b] bg-[rgba(112,70,45,0.82)] text-[var(--room-text)]'
              : 'border-[var(--room-muted)]/18 bg-[var(--room-panel)]/72 text-[var(--room-text)] hover:bg-[rgba(112,62,32,0.85)]'
          }`}
        >
          <Mic className="h-5 w-5 shrink-0 text-[#ebcbae]" />
          <div>
            <p className="text-sm font-semibold">Transcribe Voice</p>
            <p className="text-xs text-[var(--room-muted)]/75">Read spoken stories</p>
          </div>
        </button>

        <button
          type="button"
          data-room-action="summarize"
          onClick={() => {
            if (busy) return;
            setText(''); setAudio(undefined); setLiveError('');
            setSelectedTool('summarize');
            setOutput(null);
            setConsentGranted(false);
          }}
          className={`flex cursor-pointer items-center gap-3 rounded-[var(--radius-md)] border p-4 text-left backdrop-blur-md transition-colors ${
            selectedTool === 'summarize'
              ? 'border-[#e1bb9b] bg-[rgba(112,70,45,0.82)] text-[var(--room-text)]'
              : 'border-[var(--room-muted)]/18 bg-[var(--room-panel)]/72 text-[var(--room-text)] hover:bg-[rgba(112,62,32,0.85)]'
          }`}
        >
          <FileText className="h-5 w-5 shrink-0 text-[#ebcbae]" />
          <div>
            <p className="text-sm font-semibold">Memory Summary</p>
            <p className="text-xs text-[var(--room-muted)]/75">Catch up calmly</p>
          </div>
        </button>
      </div>

      {/* Consent & Execution Card (Tactile Parchment) */}
      <section className="mt-6 rounded-[var(--radius-lg)] border border-[var(--room-accent)]/35 bg-[var(--reading-panel)] p-4 text-[var(--ink-primary)] shadow-[var(--shadow-elevated)] sm:p-6">
        <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
          {live ? selectedTool === 'transcribe' ? 'Recording up to 30 seconds' : 'Text to ' + selectedTool : current.label}
        </p>

        <div className="mt-3 rounded-[var(--radius-md)] bg-[var(--bg-surface-warm)] p-4 text-sm text-[var(--ink-primary)]">
          {!live ? current.sample : <div className="grid gap-3">
            {selectedTool === 'transcribe' ?
              <input type="file" accept="audio/*" aria-label="Select audio" disabled={busy}
                onChange={e => { setAudio(e.target.files?.[0]); resetConsent(); }} /> :
              <textarea rows={5} disabled={busy} aria-label="Text to process" value={text}
                placeholder="Paste the text you want to process" maxLength={selectedTool === 'translate' ? 2000 : 8000}
                className="rounded-lg bg-[var(--bg-canvas)] p-3 text-base"
                onChange={e => { setText(e.target.value); resetConsent(); }} />}
            <label>{selectedTool === 'transcribe' ? 'Spoken language' : 'Output language'}
              <select className="ml-2 rounded-lg bg-[var(--bg-canvas)] p-2" value={language} disabled={busy}
                onChange={e => { setLanguage(e.target.value as typeof language); resetConsent(); }}>
                <option value="en-IN">English</option><option value="mr-IN">Marathi</option>
                <option value="hi-IN">Hindi</option><option value="gu-IN">Gujarati</option>
                <option value="ta-IN">Tamil</option>
              </select>
            </label>
          </div>}
        </div>

        {/* Explicit Privacy Notice & Consent */}
        <div className="mt-5 rounded-[var(--radius-md)] border border-[var(--notice-accent)]/45 bg-[var(--notice-surface)] p-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--notice-accent)]" />
            <div className="text-sm leading-relaxed text-[var(--ink-primary)]">
              <p className="font-semibold">Before sending to external AI</p>
              <p className="mt-1 text-[var(--ink-secondary)]">
                {live ? 'Apnaa will send the selected text or recording to Sarvam AI for processing. Share only content you have permission to use.'
                  : 'This preview uses a saved example and sends nothing externally.'}
              </p>
              <label className="mt-3 flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={consentGranted}
                  onChange={(e) => setConsentGranted(e.target.checked)}
                  className="h-5 w-5 shrink-0 accent-[var(--link-accent)]"
                />
                <span>I understand and want to process this item now</span>
              </label>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col items-end gap-2">
          {liveError && <p className="text-sm text-[var(--notice-accent)]">{liveError}</p>}
          <Button
            variant="primary"
            className="w-full sm:w-auto disabled:bg-[var(--disabled-surface)] disabled:text-[var(--disabled-ink)] disabled:opacity-100!"
            disabled={missing || !consentGranted || busy}
            icon={<Bot className="h-4 w-4" />}
            onClick={() => void handleRunAI()}
          >
            Process Selected Item
          </Button>
        </div>

        {output && (
          <div className="mt-6 rounded-[var(--radius-md)] border border-[var(--result-accent)]/30 bg-[var(--result-surface)] p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--result-accent)]">
              <CheckCircle2 className="h-4 w-4" />
              Result (only visible to you unless you choose to share)
            </p>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ink-primary)]">{output}</p>
          </div>
        )}
      </section>
    </div>
  );
};

