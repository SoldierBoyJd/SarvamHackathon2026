import { demoSelf } from '@/demo/accounts';
import { useFamilyHome } from '@/features/families/FamilyGate';
import { VoiceTranslation } from '@/features/translation/VoiceTranslation';
import { RoomIntro } from '@/components/scene/RoomIntro';
import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { activityKey, questionTitle, QuestionTools, useActivities } from './questions';
import { QuestionRecovery } from './QuestionRecovery';
import { useQueryClient } from '@tanstack/react-query';
import { Camera, CheckCircle2, Compass, HelpCircle, Mic, Send, Sparkles } from 'lucide-react';
import { publishEntry, respond } from '@/services/familyService';
import { Button } from '@/components/ui/Button';
import { useToastStore } from '@/components/feedback/Toast';
import type { FamilyActivity } from '@/types/domain';

type GardenTab = string; // activity id or 'ask-grandma'

export const ActivitiesPage: React.FC = () => {
  const { pushToast } = useToastStore();
  const queries = useQueryClient();
  const home = useFamilyHome();
  const self = home?.user.id ?? demoSelf.id;
  const query = useActivities();
  const activities = query.data ?? [];
  const setActivities = (update: (items: FamilyActivity[]) => FamilyActivity[]) =>
    queries.setQueryData<FamilyActivity[]>(activityKey(home?.active.id), current => update(current ?? []));
  const [params] = useSearchParams();
  const [activeTab, setActiveTab] = React.useState<GardenTab>(() =>
    params.has('ask') ? 'ask-grandma' : params.get('question') ?? '');
  const [busy, setBusy] = React.useState(false);
  const [drafts, setDrafts] = React.useState<Record<string, string>>({});
  const [triviaChoice, setTriviaChoice] = React.useState<string | null>(null);
  const [grandmaPrompt, setGrandmaPrompt] = React.useState('');

  async function ask() {
    const prompt = grandmaPrompt.trim();
    if (!prompt || busy) return;
    const today = new Date();
    const day = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const title = questionTitle(prompt);
    setBusy(true);
    try {
      const entry = home ? await publishEntry('activities', 'daily_question', day, { title, prompt }) : null;
      const id = entry?.id ?? crypto.randomUUID();
      setActivities(prev => prev.some(item => item.id === id) ? prev : [{
        id, authorId: self, version: entry?.version ?? 1, title, prompt, kind: 'daily_question', dueLabel: day,
        subtitle: 'Open for family', participantIds: [self], responses: [], userParticipated: false }, ...prev]);
    } catch { pushToast('Could not post this question.', 'warning'); return; }
    finally { setBusy(false); }
    setActiveTab('');
    setGrandmaPrompt('');
    pushToast('Question added to activities.', 'success');
  }

  const submitResponse = async (activityId: string) => {
    const text = (drafts[activityId] ?? '').trim();
    if (!text || busy) return;
    let responseId: string = crypto.randomUUID();
    if (home) {
      setBusy(true);
      try { responseId = await respond('activities', activityId, { text }); }
      catch { pushToast('Could not save your answer.', 'warning'); return; }
      finally { setBusy(false); }
    }
    setActivities((prev) =>
      prev.map((act) =>
        act.id === activityId && !act.responses.some(r => r.id === responseId)
          ? {
              ...act,
              userParticipated: true,
              responses: [
                ...act.responses,
                {
                  id: responseId,
                  memberId: self,
                  memberName: home?.user.name || (home ? 'You' : demoSelf.name),
                  relationshipLabel: 'You',
                  answerText: text,
                  createdAt: 'Just now',
                },
              ],
            }
          : act,
      ),
    );
    setDrafts((prev) => ({ ...prev, [activityId]: '' }));
    pushToast('Shared with the family.', 'success');
  };

  const selectedActivity = activities.find(a => a.id === activeTab)
    ?? activities.find(a => a.kind === 'daily_question' && !a.completed) ?? activities[0];

  return (
    <div className="animate-calm-enter mx-auto max-w-5xl px-4 py-4 sm:px-6 lg:px-10 lg:py-6">
      <RoomIntro caption="The games attic" title={<><em>Family</em> Activities</>}
        description="Share a story, take a photo or try a round of family trivia." />

      {/* Tactile Garden Table Selector */}
      <div
        role="tablist"
        aria-label="Choose a family activity"
        className="mt-6 flex flex-wrap gap-2"
      >
        {activities.map((act) => {
          const isActive = activeTab !== 'ask-grandma' && selectedActivity?.id === act.id;
          return (
            <button
              key={act.id} data-room-action={act.id}
              role="tab"
              aria-selected={isActive}
              type="button"
              onClick={() => setActiveTab(act.id)}
              className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-4 text-xs font-semibold transition-all backdrop-blur-md ${
                isActive
                  ? 'border-[var(--room-text)]/60 bg-gradient-to-r from-[var(--room-accent)] to-[#ecb385] text-[var(--room-ink)] shadow-[0_0_18px_rgba(248,176,116,0.35)]'
                  : 'border-white/15 bg-[var(--room-panel)]/72 text-[var(--room-text)] hover:border-white/30 hover:bg-[var(--room-panel)]/85'
              }`}
            >
              {act.kind === 'daily_question' && <Sparkles className="h-3.5 w-3.5" />}
              {act.kind === 'photo_challenge' && <Camera className="h-3.5 w-3.5" />}
              {act.kind === 'trivia' && <HelpCircle className="h-3.5 w-3.5" />}
              <span className="[overflow-wrap:anywhere]">{act.locked ? 'Encrypted question · ' + act.dueLabel : act.title}</span>
              {act.userParticipated && (
                <CheckCircle2
                  className={`h-3.5 w-3.5 ${isActive ? 'text-[#244735]' : 'text-[#9FD1B9]'}`}
                />
              )}
            </button>
          );
        })}

        <button
          role="tab"
          data-room-action="ask-grandma" aria-selected={activeTab === 'ask-grandma'}
          type="button"
          onClick={() => setActiveTab('ask-grandma')}
          className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-4 text-xs font-semibold transition-all backdrop-blur-md ${
            activeTab === 'ask-grandma'
              ? 'border-[#A9D1BE]/60 bg-[#3B6654] text-[var(--room-text)] shadow-[0_0_18px_rgba(88,148,111,0.45)]'
              : 'border-white/15 bg-[var(--room-panel)]/72 text-[#A9D1BE] hover:border-[#A9D1BE]/40 hover:bg-[var(--room-panel)]/85'
          }`}
        >
          <Mic className="h-3.5 w-3.5" />
          <span>Ask a question</span>
        </button>
      </div>

      {/* Focused Activity Stage */}
      {home && <p className="mt-4 text-sm">Question and answer text syncs through Apnaa’s servers. Photos and voice notes stay end-to-end encrypted.</p>}
      {home && navigator.onLine && <QuestionRecovery activities={activities} self={self} family={home.active.id}/>}
      {home && !navigator.onLine && <p role="status" className="mt-4">Offline · Showing saved questions</p>}
      {query.isError && <p className="mt-4" role="alert">Couldn’t refresh questions. <button
        className="underline" onClick={() => void query.refetch()}>Try again</button></p>}
      {!query.data && activeTab !== 'ask-grandma' ? (query.isPending && <p role="status" className="mt-6">Loading family questions…</p>) :
      activeTab === 'ask-grandma' || !activities.length ? (
        <section className="mt-6 rounded-[24px] border border-[#A9D1BE]/30 bg-[var(--room-panel)]/82 p-6 text-[var(--room-text)] shadow-[0_24px_60px_rgba(0,0,0,0.5)] backdrop-blur-xl sm:p-8">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#3B6654]/40 px-3 py-1 text-xs font-semibold tracking-wider text-[#A9D1BE] uppercase">
            <Mic className="h-3.5 w-3.5" />
            Family question
          </span>
          <h2 className="font-display mt-3 text-2xl font-medium text-[var(--room-text)] sm:text-3xl">
            What would you like to ask your family?
          </h2>
          <p className="mt-1.5 text-sm text-[var(--room-muted)]/80">
            Everyone in this home can respond here.
          </p>

          <div className="mt-5 rounded-[18px] border border-[var(--room-accent)]/35 bg-[var(--room-paper)] p-5 text-[var(--room-ink)] shadow-inner">
            <label
              htmlFor="grandma-prompt-input"
              className="block text-[11px] font-semibold tracking-wider text-[var(--room-ink)] uppercase"
            >
              Your question
            </label>
            <textarea
              id="grandma-prompt-input"
              rows={2} maxLength={500} placeholder="Ask something your family can answer…"
              value={grandmaPrompt}
              onChange={(e) => setGrandmaPrompt(e.target.value)}
              className="mt-2 w-full resize-none rounded-[12px] border border-[var(--room-accent)] bg-white/80 p-3 text-base text-[var(--room-ink)]"
            />
            <div className="mt-4 flex justify-end">
              <Button
                variant="sage"
                icon={<Compass className="h-4 w-4" />}
                onClick={ask} disabled={busy || !grandmaPrompt.trim()}
              >
                Share question
              </Button>
            </div>
          </div>
        </section>
      ) : (
        selectedActivity && (
          <section className="mt-6 rounded-[24px] border border-[var(--room-muted)]/22 bg-[var(--room-panel)]/80 p-5 text-[var(--room-text)] shadow-[0_24px_60px_rgba(0,0,0,0.52)] backdrop-blur-xl sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--room-accent)]/30 bg-[var(--room-accent)]/18 px-3 py-1 text-xs font-medium text-[var(--room-muted)]">
                {selectedActivity.kind === 'daily_question' && <Sparkles className="h-3.5 w-3.5" />}
                {selectedActivity.kind === 'photo_challenge' && <Camera className="h-3.5 w-3.5" />}
                {selectedActivity.kind === 'trivia' && <HelpCircle className="h-3.5 w-3.5" />}
                {selectedActivity.title}
              </span>
              <span className="text-xs text-[var(--room-muted)]/75">{selectedActivity.dueLabel}</span>
            </div>

            <h2 className="font-display mt-3 text-2xl font-medium text-[var(--room-text)] sm:text-3xl">
              <span className="[overflow-wrap:anywhere]">{selectedActivity.locked ? 'Encrypted family question' : selectedActivity.prompt}</span>
            </h2>
            <p className="mt-1 text-xs text-[var(--room-muted)]/75">{selectedActivity.subtitle}</p>

            <QuestionTools key={selectedActivity.id + ':' + selectedActivity.version} item={selectedActivity} />

            {/* Polaroid Pinboard for Photo Quest / Parchment Cards for Reflection */}
            {selectedActivity.responses.length > 0 && (
              <div
                className={`mt-6 grid gap-4 ${
                  selectedActivity.kind === 'photo_challenge'
                    ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                    : 'grid-cols-1 sm:grid-cols-2'
                }`}
              >
                {selectedActivity.responses.map((resp, idx) =>
                  selectedActivity.kind === 'photo_challenge' ? (
                    <figure
                      key={resp.id}
                      className={`rounded-[12px] border-[6px] border-[var(--room-text)] bg-[var(--room-text)] p-2 text-[var(--room-ink)] shadow-[0_14px_30px_rgba(0,0,0,0.4)] transition-transform hover:rotate-0 ${
                        idx % 2 === 0 ? '-rotate-1' : 'rotate-1'
                      }`}
                    >
                      {resp.photoUrl && (
                        <img
                          src={resp.photoUrl}
                          alt={resp.answerText}
                          loading="lazy"
                          className="aspect-[4/3] w-full rounded-[4px] object-cover"
                        />
                      )}
                      <figcaption className="mt-2.5 px-1 pb-1">
                        <p className="font-display text-lg font-medium text-[var(--room-ink)]">
                          {resp.answerText}
                        </p>
                        <p className="mt-1 text-[11px] text-[var(--room-ink)]">
                          {resp.memberName} · {resp.createdAt}
                        </p>
                      </figcaption>
                    </figure>
                  ) : (
                    <div
                      key={resp.id}
                      className="rounded-[16px] border border-[var(--room-accent)]/35 bg-[var(--room-paper)] p-4 text-[var(--room-ink)] shadow-md"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[var(--room-ink)]">
                          {resp.memberName} ·{' '}
                          <span className="font-normal text-[var(--room-ink)]">
                            {resp.relationshipLabel}
                          </span>
                        </span>
                        <span className="text-[var(--room-ink)]">{resp.createdAt}</span>
                      </div>
                      {resp.photoUrl && <img src={resp.photoUrl} alt="Shared response" className="mt-3 max-h-72 rounded-lg" />}
                      {resp.voiceUrl && <audio controls src={resp.voiceUrl} className="mt-3 w-full" />}
                      {resp.voiceUrl && home && <VoiceTranslation url={resp.voiceUrl} />}
                      {resp.mediaLocked && <p>Attachment key hasn’t synced yet.</p>}
                      <p className="mt-2 font-display text-xl leading-snug text-[var(--room-ink)]">
                        {resp.locked ? 'Encrypted answer' : '“' + resp.answerText + '”'}
                      </p>
                    </div>
                  ),
                )}
              </div>
            )}

            {/* Interactive Controls */}
            {selectedActivity.locked || selectedActivity.completed ? null : !home && selectedActivity.kind === 'trivia' ? (
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {['Pune Junction', 'Dadar Station', 'Lonavala Platform 2'].map((option) => {
                  const chosen = triviaChoice === option;
                  const isCorrect = option === 'Lonavala Platform 2';
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => {
                        setTriviaChoice(option);
                        pushToast(
                          isCorrect
                            ? 'Yes! Over hot vada pav during the 1991 monsoon.'
                            : 'Close — Baba says it was Lonavala Platform 2!',
                          isCorrect ? 'success' : 'info',
                        );
                      }}
                      className={`min-h-12 cursor-pointer rounded-[14px] border px-4 py-3 text-left text-sm font-medium transition-all ${
                        chosen
                          ? isCorrect
                            ? 'border-[#9FD1B9] bg-[#3B6654]/55 text-[#E3F5EC] shadow-[0_0_20px_rgba(88,148,111,0.3)]'
                            : 'border-[var(--room-accent)] bg-[var(--room-accent)]/25 text-[var(--room-text)]'
                          : 'border-white/15 bg-black/30 text-[var(--room-text)] hover:border-white/30 hover:bg-white/10'
                      }`}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                <input
                  type="text"
                  value={drafts[selectedActivity.id] ?? ''}
                  onChange={(e) =>
                    setDrafts((prev) => ({ ...prev, [selectedActivity.id]: e.target.value }))
                  }
                  placeholder="Share your answer with the family…"
                  aria-label={`Respond to ${selectedActivity.title}`}
                  className="min-h-11 flex-1 rounded-full border border-white/20 bg-black/30 px-4 text-sm text-[var(--room-text)] placeholder:text-[var(--room-muted)]/60"
                />
                <Button
                  variant="primary"
                  icon={<Send className="h-4 w-4" />}
                  disabled={busy || !drafts[selectedActivity.id]?.trim()}
                  onClick={() => submitResponse(selectedActivity.id)}
                >
                  Participate
                </Button>
              </div>
            )}
          </section>
        )
      )}
    </div>
  );
};
