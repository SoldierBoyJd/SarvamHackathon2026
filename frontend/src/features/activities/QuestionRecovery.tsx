import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useToastStore } from '@/components/feedback/Toast';
import { apnaaApi, ensureLiveContext, type Recovery } from '@/services/apnaaApi';
import type { FamilyActivity } from '@/types/domain';
import { activityKey, questionTitle } from './questions';

type Candidate = { id:string; label:string; value:Recovery };

function candidates(activities: FamilyActivity[], self: string) {
  const items: Candidate[] = [];
  for (const q of activities) {
    if (!q.version) continue;
    const ref = {entry_id:q.id, version:q.version};
    if (q.legacy && !q.locked && q.authorId === self) {
      items.push({id:q.id, label:q.prompt, value:{...ref, shared:{title:q.title || questionTitle(q.prompt), prompt:q.prompt}}});
    }
    for (const r of q.responses) {
      if (!r.legacy || r.locked || r.memberId !== self) continue;
      items.push({id:r.id, label:'Answer · ' + r.answerText, value:{...ref, answer_id:r.id,
        shared:{text:r.answerText, name:r.memberName, hasMedia:!!(r.voiceUrl || r.photoUrl)}}});
    }
  }
  return items;
}

export function QuestionRecovery({activities, self, family}: {
  activities:FamilyActivity[]; self:string; family:string;
}) {
  const queries = useQueryClient();
  const toast = useToastStore(s => s.pushToast);
  const [busy, setBusy] = useState(false);
  const [selected, select] = useState<string[]>([]);
  const choices = candidates(activities, self);
  if (!choices.length) return null;
  const pending = choices.filter(item => selected.includes(item.id));
  async function recover() {
    if (busy || !pending.length) return;
    setBusy(true);
    try {
      for (let i = 0; i < pending.length; i += 50) {
        const ctx = await ensureLiveContext();
        if (ctx.userId !== self || ctx.familyId !== family) return;
        await apnaaApi.recoverQuestions(family, pending.slice(i,i+50).map(item => item.value));
      }
      select([]);
      toast('Your selected text is available on other family devices.', 'success');
    } catch {
      toast('Some items couldn’t sync. Review the remaining items and try again.', 'warning');
    } finally {
      await queries.invalidateQueries({queryKey:activityKey(family)});
      setBusy(false);
    }
  }
  return <details className="mt-4 rounded-2xl bg-[var(--room-panel)] p-4 text-sm text-[var(--room-text)]">
    <summary className="cursor-pointer font-semibold">Recover older questions and answers ({choices.length})</summary>
    <p className="my-3">Choose your older text to make it readable on every family device. Apnaa’s server will be able to read the selected text and your display name. The original encrypted copies stay intact. Photos and recordings stay end-to-end encrypted.</p>
    <fieldset disabled={busy}>
      <label className="flex min-h-11 items-center gap-3 font-semibold">
        <input type="checkbox" checked={pending.length === choices.length}
          onChange={e => select(e.target.checked ? choices.map(c => c.id) : [])}/>Select all my readable text
      </label>
      <div className="max-h-60 overflow-y-auto border-y border-white/20">
        {choices.map(item => <label key={item.id} className="flex min-h-11 items-center gap-3 py-2">
          <input type="checkbox" checked={selected.includes(item.id)}
            onChange={e => select(e.target.checked ? [...selected,item.id] : selected.filter(id => id !== item.id))}/>
          <span className="[overflow-wrap:anywhere]">{item.label}</span>
        </label>)}
      </div>
      <button type="button" disabled={!pending.length} onClick={() => void recover()}
        className="mt-3 min-h-11 rounded-full bg-[#fff2dc] px-4 text-[#572711] disabled:opacity-60">
        {busy ? 'Recovering…' : 'Recover selected text'}
      </button>
    </fieldset>
  </details>;
}
