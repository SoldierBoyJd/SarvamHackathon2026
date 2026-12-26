import { RoomIntro } from '@/components/scene/RoomIntro';
import React from 'react';
import { Bot, Languages, FileText, Mic, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';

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

export const AICompanionPage: React.FC = () => {
  const [selectedTool, setSelectedTool] = React.useState<AITool>('translate');
  const [consentGranted, setConsentGranted] = React.useState(false);
  const [output, setOutput] = React.useState<string | null>(null);

  const current = SAMPLE_INPUTS[selectedTool];

  const handleRunAI = () => {
    if (!consentGranted) return;
    setOutput(current.result);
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
            setSelectedTool('translate');
            setOutput(null);
            setConsentGranted(false);
          }}
          className={`flex cursor-pointer items-center gap-3 rounded-[var(--radius-md)] border p-4 text-left backdrop-blur-md transition-colors ${
            selectedTool === 'translate'
              ? 'border-[#C6B1DF] bg-[rgba(92,72,117,0.82)] text-[var(--room-text)]'
              : 'border-[var(--room-muted)]/18 bg-[var(--room-panel)]/72 text-[var(--room-text)] hover:bg-[rgba(75,48,126,0.85)]'
          }`}
        >
          <Languages className="h-5 w-5 shrink-0 text-[#D5BEEB]" />
          <div>
            <p className="text-sm font-semibold">Translate</p>
            <p className="text-xs text-[var(--room-muted)]/75">Bridge languages</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setSelectedTool('transcribe');
            setOutput(null);
            setConsentGranted(false);
          }}
          className={`flex cursor-pointer items-center gap-3 rounded-[var(--radius-md)] border p-4 text-left backdrop-blur-md transition-colors ${
            selectedTool === 'transcribe'
              ? 'border-[#C6B1DF] bg-[rgba(92,72,117,0.82)] text-[var(--room-text)]'
              : 'border-[var(--room-muted)]/18 bg-[var(--room-panel)]/72 text-[var(--room-text)] hover:bg-[rgba(75,48,126,0.85)]'
          }`}
        >
          <Mic className="h-5 w-5 shrink-0 text-[#D5BEEB]" />
          <div>
            <p className="text-sm font-semibold">Transcribe Voice</p>
            <p className="text-xs text-[var(--room-muted)]/75">Read spoken stories</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setSelectedTool('summarize');
            setOutput(null);
            setConsentGranted(false);
          }}
          className={`flex cursor-pointer items-center gap-3 rounded-[var(--radius-md)] border p-4 text-left backdrop-blur-md transition-colors ${
            selectedTool === 'summarize'
              ? 'border-[#C6B1DF] bg-[rgba(92,72,117,0.82)] text-[var(--room-text)]'
              : 'border-[var(--room-muted)]/18 bg-[var(--room-panel)]/72 text-[var(--room-text)] hover:bg-[rgba(75,48,126,0.85)]'
          }`}
        >
          <FileText className="h-5 w-5 shrink-0 text-[#D5BEEB]" />
          <div>
            <p className="text-sm font-semibold">Memory Summary</p>
            <p className="text-xs text-[var(--room-muted)]/75">Catch up calmly</p>
          </div>
        </button>
      </div>

      {/* Consent & Execution Card (Tactile Parchment) */}
      <section className="mt-6 rounded-[var(--radius-lg)] border border-[var(--room-accent)]/35 bg-[var(--room-paper)] p-6 text-[var(--room-ink)] shadow-[var(--shadow-parchment)]">
        <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
          {current.label}
        </p>

        <div className="mt-3 rounded-[var(--radius-md)] bg-[var(--bg-surface-warm)] p-4 text-sm text-[var(--ink-primary)]">
          {current.sample}
        </div>

        {/* Explicit Privacy Notice & Consent */}
        <div className="mt-5 rounded-[var(--radius-md)] border border-[var(--accent-ochre)]/35 bg-[var(--accent-ochre-soft)] p-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-ochre)]" />
            <div className="text-xs leading-relaxed text-[var(--ink-primary)]">
              <p className="font-semibold">Before sending to external AI</p>
              <p className="mt-1 text-[var(--ink-secondary)]">
                This family item is currently encrypted on your device. Proceeding will decrypt
                only this selected snippet and send it to an external AI provider to generate the{' '}
                {selectedTool}. It is not used to train public models.
              </p>
              <label className="mt-3 flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={consentGranted}
                  onChange={(e) => setConsentGranted(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent-terracotta)]"
                />
                <span>I understand and want to process this item now</span>
              </label>
            </div>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <Button
            variant="primary"
            disabled={!consentGranted}
            icon={<Bot className="h-4 w-4" />}
            onClick={handleRunAI}
          >
            Process Selected Item
          </Button>
        </div>

        {output && (
          <div className="mt-6 rounded-[var(--radius-md)] border border-[var(--accent-sage)]/30 bg-[var(--accent-sage-soft)] p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-sage)]">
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

