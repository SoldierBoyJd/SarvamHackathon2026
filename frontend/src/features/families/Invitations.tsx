import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeCanvas } from 'qrcode.react';
import { AtSign, Camera, Check, Copy, Download, House, Link2, Mail, QrCode, RefreshCw, Share2, Sprout, X } from 'lucide-react';
import { apnaaApi as api, ApiError, type Account, type Pass, type Preview, type Profile } from '@/services/apnaaApi';
import { parseInvite, scanInvite } from './inviteLink';
import './invitations.css';

function problem(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 429) return 'Too many attempts. Please wait 15 minutes before trying again.';
    if (error.status === 410) return 'This invitation was already opened, revoked or expired. Ask for a new one.';
    if (error.message === 'already_joined') return 'Already a member of this home.';
    if (error.message === 'already_requested') return 'Your request is already waiting for approval.';
    if (error.message === 'invalid_username') return 'Enter an exact username or a verified email address.';
    if (error.status === 422) return 'Check the details and try again.';
    if (error.status === 403) return 'Only the owner or an administrator can do this.';
    if (error.status === 404) return 'No match available. Check the username or share a private link.';
    if (error.status === 409) return 'That action is no longer available. Refresh and try again.';
  }
  return 'Could not complete that action. Check your connection and try again.';
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [notice, say] = useState('');
  async function run(action: () => Promise<void>) {
    if (busy) return;
    say(''); setBusy(true);
    try { await action(); } catch (e) { say(problem(e)); }
    finally { setBusy(false); }
  }
  return { busy, notice, say, run };
}

export function InvitationModal({ title, close, children, busy }: { title: string; close: () => void; children: ReactNode; busy?: boolean }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = box.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog className="apnaa-letter" ref={box} aria-label={title} onCancel={event => busy ? event.preventDefault() : close()}>
    <div className="letter-sheet">
      <button type="button" className="letter-x" onClick={close} disabled={busy} aria-label="Close"><X /></button>
      <div className="letter-mark"><Sprout size={24} /></div>
      <h2>{title}</h2>
      {children}
    </div>
  </dialog>;
}

function SharePass({ pass, name }: { pass: Pass; name: string }) {
  const qr = useRef<HTMLDivElement>(null);
  const [notice, say] = useState('');
  const [showQR, reveal] = useState(false);
  const url = location.origin + '/join#' + pass.token;
  const message = 'Join ' + name + ' on Apnaa. Use code ' + pass.code +
    ' or open this private invitation once. The first open uses both. A family administrator will review your request.';
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); say('Copied to clipboard.'); }
    catch { say('Select and copy the code or link below.'); }
  }
  async function share() {
    if (!navigator.share) return copy(message + '\n' + url);
    try { await navigator.share({ title: name, text: message, url }); }
    catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) await copy(url); }
  }
  function download() {
    const source = qr.current?.querySelector('canvas');
    if (!source) return;
    const canvas = document.createElement('canvas');
    canvas.width = 800; canvas.height = 1020;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff5df'; ctx.fillRect(0, 0, 800, 1020);
    ctx.textAlign = 'center'; ctx.fillStyle = '#7a3f23'; ctx.font = 'italic 68px Georgia';
    ctx.fillText('Apnaa', 400, 98);
    ctx.font = '44px Georgia'; ctx.fillText(name, 400, 180, 710);
    ctx.drawImage(source, 100, 215);
    ctx.font = 'bold 68px monospace'; ctx.fillText(pass.code, 400, 894);
    ctx.font = '26px sans-serif'; ctx.fillText('One use · Expires ' + new Date(pass.expires).toLocaleString(), 400, 960);
    const anchor = document.createElement('a');
    anchor.href = canvas.toDataURL(); anchor.download = 'Apnaa-invitation.png'; anchor.click();
  }
  return <div className="invite-ui">
    <div className="pass-paper">
      <small>Single use · {name}</small>
      <button className="pass-number" onClick={() => copy(pass.code)} aria-label="Copy invitation code">
        {pass.code.slice(0, 3)} {pass.code.slice(3)} <Copy size={17} />
      </button>
      <p>Expires {new Date(pass.expires).toLocaleString()}</p>
      <button className="pass-seal" onClick={() => reveal(!showQR)} aria-expanded={showQR}><QrCode /> {showQR ? 'Hide QR' : 'Show QR'}</button>
      {showQR && <div ref={qr}>
        <QRCodeCanvas value={url} size={600} marginSize={4} level="M" title="Scan to join this home" />
        <button onClick={download}><Download /> Save invitation card</button>
      </div>}
    </div>
    <button className="invite-main" onClick={share}><Share2 /> Share invitation</button>
    <div className="invite-line">
      <button onClick={() => copy(url)}><Link2 /> Copy link</button>
      <a href={'https://wa.me/?text=' + encodeURIComponent(message + '\n' + url)} target="_blank" rel="noreferrer">WhatsApp</a>
      <a href={'mailto:?subject=Join%20my%20family%20on%20Apnaa&body=' + encodeURIComponent(message + '\n' + url)}>Email</a>
    </div>
    {notice && <p role="status">{notice}</p>}
    <input aria-label="Invitation link" value={url} readOnly onFocus={e => e.target.select()} />
    <p>Share with one person. Opening the link, entering the code or scanning the QR uses all three. You can revoke it under Invitations.</p>
  </div>;
}

export function InviteSomeone({ family }: { family: Profile }) {
  const [direct, setDirect] = useState(false);
  const [pass, setPass] = useState<Pass>();
  const [address, setAddress] = useState('');
  const { run, busy, say, notice } = useAction();
  const queries = useQueryClient();
  if (pass) return <SharePass pass={pass} name={family.name} />;
  return <div className="invite-ui">
    <div className="invite-tabs">
      <button aria-pressed={!direct} onClick={() => { setDirect(false); say(''); }}><Link2 /> Code & link</button>
      <button aria-pressed={direct} onClick={() => { setDirect(true); say(''); }}><AtSign /> Direct invite</button>
    </div>
    {direct ? <form onSubmit={e => {
      e.preventDefault();
      void run(async () => {
        await api.invite(family.id, address.trim());
        say(address.replace(/^@/, '').includes('@') ? 'If the address matches an account that accepts email lookup, the invitation will appear in Apnaa.' : 'Invitation sent to their Apnaa inbox.');
        setAddress('');
        void queries.invalidateQueries({ queryKey: ['manage'] });
      });
    }}>
      <label>Exact @username or verified email<input required value={address} onChange={e => setAddress(e.target.value)}
        autoCapitalize="none" maxLength={254} placeholder="@rohan.doshi" /></label>
      <p>The recipient has 24 hours to accept in Apnaa. Only invite someone you trust. No email is sent.</p>
      <button className="invite-main" disabled={busy || !address.trim()}><Mail /> Send in Apnaa</button>
      {address.trim().replace(/^@/, '').includes('@') &&
        <button type="button" disabled={busy} onClick={() => run(async () => {
          await api.cancelEmail(family.id, address.trim());
          say('Any pending invitation to this address was revoked.'); setAddress('');
        })}>Revoke by email</button>}
    </form> : <>
      <p>Invite one person to {family.name}. The code, link and QR expire together on first open or after 24 hours. An owner or administrator still approves the request.</p>
      <button className="invite-main" disabled={busy} onClick={() => run(async () => {
        setPass(await api.issue(family.id));
        void queries.invalidateQueries({ queryKey: ['manage'] });
      })}><Mail /> {busy ? 'Preparing…' : 'Create 24-hour invitation'}</button>
    </>}
    <p role="status">{notice}</p>
  </div>;
}

type JoinProps = { user: Account; openFamily: (id: string) => void; token?: string; onDone?: () => void };
export function JoinPanel({ user, openFamily, token, onDone }: JoinProps) {
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [relation, setRelation] = useState('');
  const { run, busy, notice, say } = useAction();
  const picker = useRef<HTMLInputElement>(null);
  const queries = useQueryClient();
  const inbox = useQuery({ queryKey: ['invitations', user.id], queryFn: api.invitations });
  const requests = useQuery({ queryKey: ['requests', user.id], queryFn: api.requests });
  async function find(secret: string) {
    if (!secret) { say('Enter six digits or choose a valid Apnaa QR image.'); return; }
    setPreview(await api.preview(secret));
    setCode('');
  }
  const opening = useRef<{ key: string; promise: Promise<Preview> } | null>(null);
  useEffect(() => {
    if (!token) return;
    let ignore = false;
    const key = user.id + ':' + token;
    if (opening.current?.key !== key) opening.current = { key, promise: api.preview(token) };
    opening.current.promise.then(p => { if (!ignore) setPreview(p); })
      .catch(e => { if (!ignore) say(problem(e)); });
    return () => { ignore = true; };
  }, [token, say, user.id]);
  function refresh() {
    void inbox.refetch(); void requests.refetch();
  }
  return <section className="invite-ui">
    {preview ? <form onSubmit={e => {
      e.preventDefault();
      void run(async () => {
        const sent = await api.apply(preview, relation.trim());
        try { localStorage.setItem('apnaa:waiting:' + user.id, sent.id); } catch { /* Use inbox */ }
        say('Request sent. Your home opens when an administrator approves.');
        setPreview(undefined); setCode('');
        void queries.invalidateQueries({ queryKey: ['requests'] });
        onDone?.();
      });
    }}>
      <div className="pass-paper"><House /><h3>{preview.family_name}</h3><p>Invited by {preview.inviter}</p></div>
      <p>This invitation is now closed to others. Finish your request here before leaving this page.</p>
      <label>Your relationship<input required maxLength={80} placeholder="Cousin" value={relation} onChange={e => setRelation(e.target.value)} /></label>
      <button className="invite-main" disabled={busy || !relation.trim()}>Request to join</button>
      <button type="button" onClick={() => { setPreview(undefined); say(''); }}>Use another code</button>
    </form> : <form onSubmit={e => {
      e.preventDefault();
      void run(() => find(parseInvite(code, location.origin)));
    }}>
      <p>Opening a code, QR or link uses the invitation immediately.</p>
      <label>Invitation code<input className="invite-code" inputMode="numeric" autoComplete="one-time-code"
        onPaste={e => {
          const secret = parseInvite(e.clipboardData.getData('text'), location.origin);
          if (secret.length === 43) { e.preventDefault(); void run(() => find(secret)); }
        }}
        placeholder="000 000" value={code} maxLength={7} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} /></label>
      <button className="invite-main" disabled={busy || code.length !== 6}>Find my family</button>
      <input type="file" hidden ref={picker} accept="image/*" onChange={e => {
        const file = e.target.files?.[0]; e.target.value = '';
        if (file) void run(async () => find(await scanInvite(file).catch(() => '')));
      }} />
      <button type="button" disabled={busy} onClick={() => picker.current?.click()}><Camera /> Scan or upload QR</button>
    </form>}
    <p role="status">{notice}</p>
    <div className="invite-line"><strong>Invitations</strong><button aria-label="Refresh invitations" onClick={refresh}><RefreshCw /></button></div>
    {inbox.isError || requests.isError ? <p>Couldn’t load your inbox. Try refreshing.</p> : <>
      {inbox.data?.map(inv => <div className="invite-item" key={inv.id}>
        <strong>{inv.family_name}</strong>
        <div className="invite-line">
          <button disabled={busy} onClick={() => run(async () => { await api.decideInvitation(inv.id, 'reject'); refresh(); })}>Decline</button>
          <button className="invite-main" disabled={busy} onClick={() => run(async () => {
            const result = await api.decideInvitation(inv.id, 'accept');
            onDone?.(); openFamily(result.family_id);
          })}><Check /> Accept</button>
        </div>
      </div>)}
      {inbox.data?.length === 0 && <p>No direct invitations yet.</p>}
      {requests.data?.slice(0, 5).map(item => <div key={item.id} className="invite-line">
        <span>{item.family_name}</span>
        {item.family_id ? <button onClick={() => { onDone?.(); openFamily(item.family_id!); }}>Enter home</button> :
          <small>{item.state === 'pending' ? 'Awaiting approval' : item.state}</small>}
      </div>)}
    </>}
  </section>;
}

export function Discovery({ user, onSaved }: { user: Account; onSaved:(user:Account)=>void }) {
  const [handle, setHandle] = useState(user.username ?? '');
  const [visible, setVisible] = useState(user.discoverable);
  const [email, setEmail] = useState(user.by_email);
  const { run, busy, notice, say } = useAction();
  return <form className="invite-ui" onSubmit={e => {
    e.preventDefault();
    void run(async () => {
      try {
        const saved = await api.identity(handle, visible, email);
        onSaved(saved);
        say('Saved as @' + saved.username);
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) say('That username is unavailable. Choose another.');
        else throw err;
      }
    });
  }}>
    <label>Apnaa username<input value={handle} required maxLength={24} pattern="[a-z][a-z0-9._]{2,23}"
      autoCapitalize="none" onChange={e => setHandle(e.target.value.toLowerCase().replace(/^@/, ''))} /></label>
    <p>Use 3–24 letters, numbers, dots or underscores. Start with a letter.</p>
    <label className="invite-choice"><input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)} /> Allow exact username invites</label>
    <label className="invite-choice"><input type="checkbox" disabled={!user.email_ready} checked={email}
      onChange={e => setEmail(e.target.checked)} /> Allow verified email lookup</label>
    {!user.email_ready && <p>Confirm your email and sign in again to enable email lookup.</p>}
    <button className="invite-main" disabled={busy}>Save invitation preferences</button>
    <p role="status">{notice}</p>
  </form>;
}

export function InvitationManager({ family, requests }: { family: Profile; requests: boolean }) {
  const familyId = family.id;
  const [replacement, show] = useState<Pass>();
  const { data, isError, refetch } = useQuery({ queryKey: ['manage', familyId], queryFn: () => api.manage(familyId) });
  const { run, busy, notice, say } = useAction();
  const queries = useQueryClient();
  if (!data) return <section className="invite-ui"><button onClick={() => void refetch()}>{isError ? 'Retry loading invitations' : 'Loading…'}</button></section>;
  return <section className="invite-ui">
    {requests ? <>
      <strong>Joining requests</strong>
      {!data.requests.length && <p>No requests waiting for review.</p>}
      {data.requests.map(item => <div key={item.id} className="invite-item">
        <strong>{item.name || 'Apnaa member'} {item.username && '@' + item.username}</strong>
        <p>{item.relationship}</p>
        <div className="invite-line">{(['decline', 'approve'] as const).map(choice =>
          <button key={choice} disabled={busy} className={choice === 'approve' ? 'invite-main' : ''} onClick={() => run(async () => {
            await api.decide(item.id, choice);
            await refetch();
            void queries.invalidateQueries({ queryKey: ['members'] });
            say(choice === 'approve' ? 'Member approved.' : 'Request declined.');
          })}>{choice === 'approve' ? 'Approve' : 'Decline'}</button>)}</div>
      </div>)}
    </> : <>
      {replacement && <InvitationModal title="Your new invitation" close={() => show(undefined)}>
        <SharePass pass={replacement} name={family.name} />
      </InvitationModal>}
      <strong>Single-use passes and username invitations</strong>
      <p>For privacy, email invitations are hidden. To revoke one, enter the same address under Direct invite.</p>
      {!data.links.length && !data.direct.length && <p>No active invitations.</p>}
      {[...data.links, ...data.direct].map(item => <div key={item.id} className="invite-item">
        <strong>{'reusable' in item ? 'opened' in item && item.opened ? 'Opened · no more uses' : 'Single use' : 'Direct invitation'}</strong>
        <p>Expires {new Date(item.expires).toLocaleString()}</p>
        {'reusable' in item && <button disabled={busy} onClick={() => {
          if (!window.confirm('Replace this code and link? Pending requests for this invitation will close.')) return;
          void run(async () => {
            show(await api.issue(familyId, item.id)); await refetch();
          });
        }}>Replace code &amp; link</button>}
        <button disabled={busy} onClick={() => run(async () => {
          if ('reusable' in item) await api.revoke(item.id);
          else await api.decideInvitation(item.id, 'revoke');
          await refetch(); say('Invitation revoked.');
        })}>Revoke</button>
      </div>)}
    </>}
    <p role="status">{notice}</p>
  </section>;
}
