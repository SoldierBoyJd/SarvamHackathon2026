import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { useFamilyHome } from '@/features/families/FamilyGate';
import { useToastStore } from '@/components/feedback/Toast';
import { syncFamilyKeys } from '@/crypto/e2eeAdapter';
import { ApiError, apnaaApi, ensureLiveContext } from '@/services/apnaaApi';
import { familyService } from '@/services/familyService';
import { updateQuestions } from '@/offline/questionCopies';
import type { FamilyActivity } from '@/types/domain';
import { demoSelf } from '@/demo/accounts';

export const questionTitle = (prompt: string) => prompt.length > 40 ? prompt.slice(0, 39) + '…' : prompt;
export const activityKey = (family?: string) => ['activities', family ?? 'demo'] as const;

export function useActivities() {
  const home = useFamilyHome();
  const family = home?.active.id;
  const query = useQuery({
    queryKey: activityKey(family),
    queryFn: () => familyService.getActivities(family ?? 'demo'),
    networkMode: 'always',
    refetchOnReconnect: 'always',
    staleTime: 60000,
    refetchOnWindowFocus: !!family,
    structuralSharing(previous, next) {
      // A temporary key-store failure must not replace already decrypted text.
      // Reuse only immutable replies and the exact same question revision.
      const prior = new Map((previous as FamilyActivity[] | undefined)?.map(a => [a.id, a]));
      return (next as FamilyActivity[]).map(item => {
        const old = prior.get(item.id);
        if (!old || !family) return item;
        if (item.locked && !old.locked && old.version === item.version)
          item = { ...item, title: old.title, prompt: old.prompt, locked: false };
        if (!item.responses.some(r => r.locked)) return item;
        const answers = new Map(old.responses.map(r => [r.id, r]));
        return { ...item, responses: item.responses.map(r => r.locked ? answers.get(r.id) ?? r : r) };
      });
    },
  });
  const locked = query.data?.find(a => a.locked || a.responses.some(r => r.locked || r.mediaLocked));
  const retryId = locked && family ? [family, locked.id, locked.version, locked.responses.length].join(':') : '';
  const attempted = useRef('');
  useEffect(() => {
    if (!navigator.onLine || !retryId || attempted.current === retryId) return;
    // Catch a key-box notification missed while the socket was opening.
    // Further retries are manual or driven by a new key event, never polling.
    const timer = window.setTimeout(() => {
      attempted.current = retryId;
      void syncFamilyKeys(true).catch(() => undefined);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [retryId]);
  return query;
}

export function QuestionTools({ item }: { item: FamilyActivity }) {
  const home = useFamilyHome();
  const queries = useQueryClient();
  const pushToast = useToastStore(s => s.pushToast);
  const author = item.authorId === (home?.user.id ?? demoSelf.id);
  const { data: members } = useQuery({
    queryKey: ['members'], queryFn: familyService.getMembers,
    enabled: !!home && !author && item.kind === 'daily_question',
  });
  const role = members?.find(m => m.id === home?.user.id)?.familyRole;
  const canDelete = author || role === 'owner' || role === 'administrator';
  const [mode, setMode] = useState<'edit' | 'delete'>();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const needsKey = item.locked || item.responses.some(r => r.locked || r.mediaLocked);
  const key = activityKey(home?.active.id);

  async function retry() {
    setBusy(true);
    try {
      const learned = await syncFamilyKeys(true);
      if (!learned) await queries.invalidateQueries({ queryKey: key });
    } catch { pushToast('Could not sync family keys. Try again when connected.', 'warning'); }
    finally { setBusy(false); }
  }

  async function save() {
    const prompt = draft.trim();
    if (busy || !mode || (mode === 'edit' && !prompt)) return;
    const title = questionTitle(prompt);
    setBusy(true);
    try {
      let version = item.version;
      if (home) {
        if (!version) throw new Error('Missing question version');
        if (mode === 'edit') {
          if ((await ensureLiveContext()).familyId !== home.active.id) return;
          const entry = await apnaaApi.editQuestion(item.id, version, item.dueLabel, { title, prompt });
          version = entry.version;
          await updateQuestions(home.user.id, home.active.id, rows => {
            const row = rows.find(q => q.id === item.id);
            if (row && row.version < entry.version) Object.assign(row, entry);
          });
        } else {
          await apnaaApi.deleteQuestion(item.id, version);
          await updateQuestions(home.user.id, home.active.id, rows => {
            const index = rows.findIndex(q => q.id === item.id);
            if (index >= 0) rows.splice(index, 1);
          });
        }
      }
      queries.setQueryData<FamilyActivity[]>(key, rows => mode === 'delete'
        ? rows?.filter(row => row.id !== item.id)
        : rows?.map(row => row.id === item.id && row.version === item.version
          ? { ...row, title, prompt, version, legacy:false } : row));
      setMode(undefined);
      pushToast(mode === 'edit' ? 'Question updated.' : 'Question deleted.', 'success');
    } catch (e) {
      if (e instanceof ApiError && [404,409].includes(e.status)) {
        void queries.invalidateQueries({ queryKey: key });
        pushToast('This question changed on another device. Check the latest version.', 'warning');
      } else pushToast('Could not save the change. Please try again.', 'warning');
    } finally { setBusy(false); }
  }

  if (mode) return <form onSubmit={e => { e.preventDefault(); void save(); }}
    className="mt-4 max-w-lg rounded-2xl bg-[#30180f]/95 p-4 text-base text-white">
    {mode === 'edit' ? <label className="block">Edit question
      <textarea autoFocus required maxLength={500} rows={3} value={draft}
        onChange={e => setDraft(e.target.value)}
        className="mt-2 block w-full rounded-xl bg-[#fff2dc] p-3 text-[#30180f]" />
    </label> : <p>Delete this question and all its answers for everyone in the family? This cannot be undone.</p>}
    {item.legacy && mode === 'edit' && <p className="mt-2 text-sm">Saving makes the new text readable by Apnaa’s server so it can sync to every family device.</p>}
    <div className="mt-3 flex flex-wrap justify-end gap-3 text-sm">
      <button type="button" disabled={busy} onClick={() => setMode(undefined)}>Cancel</button>
      <button className="min-h-11 rounded-full bg-[#fff2dc] px-4 text-[#572711] disabled:opacity-60"
        disabled={busy || (mode === 'edit' && (!draft.trim() || draft.trim() === item.prompt))}>
        {busy ? 'Saving…' : mode === 'edit' ? 'Save changes' : 'Confirm deletion'}
      </button>
    </div>
  </form>;

  return <>
    {needsKey && <div className="mt-3 max-w-lg text-sm" role="status">
      {item.locked || item.responses.some(r=>r.locked) ?
        <p>This device needs an older key for {item.locked ? 'this question' : 'some answers'}. The author can use “Recover older questions and answers” in Activities on a device that can still read them.</p> :
        <p>Sync family keys to open the encrypted attachments.</p>}
      <button className="inline-flex min-h-11 items-center gap-2" disabled={busy} onClick={retry}>
        <RefreshCw size={15}/>{busy ? 'Syncing…' : 'Retry sync'}
      </button>
    </div>}
    {item.kind === 'daily_question' && canDelete && <div className="mt-2 flex flex-wrap gap-x-5 text-sm">
      {author && !item.completed && !item.locked && <button className="inline-flex min-h-11 items-center gap-2"
        onClick={() => { setDraft(item.prompt); setMode('edit'); }}><Pencil size={15}/>Edit question</button>}
      <button className="inline-flex min-h-11 items-center gap-2" onClick={() => setMode('delete')}>
        <Trash2 size={15}/>Delete question
      </button>
    </div>}
  </>;
}
