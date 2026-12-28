import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useToastStore } from '@/components/feedback/Toast';
import { apnaaApi, ApiError } from '@/services/apnaaApi';
import type { FamilyMember } from '@/types/domain';
import { useFamilyHome } from './FamilyGate';
import { InvitationModal } from './Invitations';

export type FamilyAction =
  | { kind: 'manage' }
  | { kind: 'relationship' | 'remove'; member: FamilyMember };

export function FamilyManagement({ action, owner, close }: {
  action: FamilyAction;
  owner: boolean;
  close: () => void;
}) {
  const home = useFamilyHome()!;
  const family = home.active;
  const queries = useQueryClient();
  const toast = useToastStore(s => s.pushToast);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const initial = action.kind === 'manage' ? family.name : action.member.relationship ?? '';
  const [value, setValue] = useState(initial);
  const text = value.trim();
  const destructive = deleting || action.kind === 'remove';
  const title = deleting ? 'Delete family?' : action.kind === 'manage' ? 'Manage family' :
    action.kind === 'remove' ? 'Remove member?' : 'Edit relationship';
  const submit = deleting ? 'Delete family' : action.kind === 'remove' ? 'Remove member' :
    action.kind === 'manage' ? 'Save name' : 'Save relationship';
  const valid = deleting ? owner && text === family.name :
    action.kind === 'manage' ? text && text !== initial :
    action.kind === 'relationship' ? owner && text !== initial : true;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !valid) return;
    setBusy(true);
    setError('');
    try {
      if (deleting) {
        await apnaaApi.deleteFamily(family.id);
        toast('Family deleted.', 'success');
        home.openFamily();
      } else if (action.kind === 'manage') {
        home.onRenamed(await apnaaApi.renameFamily(family.id, text));
        toast('Family name updated.', 'success');
      } else {
        if (action.kind === 'relationship') {
          await apnaaApi.setRelationship(family.id, action.member.id, text || null);
          toast('Relationship updated.', 'success');
        } else {
          await apnaaApi.removeMember(family.id, action.member.id);
          toast('Member removed from this family.', 'success');
          for (const key of ['manage', 'conversations', 'call-history']) {
            void queries.invalidateQueries({ queryKey: [key] });
          }
        }
        void queries.invalidateQueries({ queryKey: ['members'] });
      }
      close();
    } catch (e) {
      if (e instanceof ApiError && [403, 404].includes(e.status)) {
        setError('This action is no longer available. Refresh the family and try again.');
        void queries.invalidateQueries({ queryKey: ['members'] });
      } else {
        setError('Couldn’t confirm the change. Check your connection and refresh before trying again.');
      }
    } finally {
      setBusy(false);
    }
  }

  return <InvitationModal title={title} close={close} busy={busy}>
    <div className="invite-ui">
      <form onSubmit={save}>
        {deleting ? <>
          <p>Everyone will lose access to <strong>{family.name}</strong>. Its conversations, memories,
            activities, events and invitations will be permanently deleted. Accounts and other families will stay intact.</p>
          <label>Type <strong>{family.name}</strong> to confirm
            <input autoComplete="off" disabled={busy} value={value} onChange={e => setValue(e.target.value)} />
          </label>
        </> : action.kind === 'manage' ?
          <label>Family name
            <input required maxLength={80} disabled={busy} value={value} onChange={e => setValue(e.target.value)} />
          </label> : action.kind === 'relationship' ? <>
            <label>Relationship for <strong>{action.member.name}</strong>
              <input placeholder="Dad, Sister, Cousin…" maxLength={80} disabled={busy}
                value={value} onChange={e => setValue(e.target.value)} />
            </label>
            <p>Everyone in {family.name} will see this label. Clear it to show the default role.
              Changing the label keeps permissions the same.</p>
          </> : <>
            <p>Remove <strong>{action.member.name}</strong> from <strong>{family.name}</strong>?</p>
            <p>They’ll lose access to this home and its conversations. Their past contributions will stay.
              They’ll need to join again to regain access.</p>
          </>}
        {error && <p role="alert">{error}</p>}
        <div className="invite-tabs">
          <button type="button" disabled={busy} onClick={close}>Cancel</button>
          <button type="submit" disabled={busy || !valid} className={destructive ? 'family-danger' : 'invite-main'}>
            {busy ? 'Working…' : submit}
          </button>
        </div>
      </form>
      {owner && action.kind === 'manage' && !deleting && <div className="family-delete">
        <button disabled={busy} onClick={() => { setError(''); setValue(''); setDeleting(true); }}>
          <Trash2 /> Delete family
        </button>
      </div>}
    </div>
  </InvitationModal>;
}
