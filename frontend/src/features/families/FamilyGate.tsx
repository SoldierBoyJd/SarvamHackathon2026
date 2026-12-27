import { useCallStore } from '@/features/calls/callStore';
import { useAppPreferences } from '@/offline/queue/syncStore';
import { familyService } from '@/services/familyService';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, Copy, House, Mail, RefreshCw, Users } from 'lucide-react';
import { apnaaApi, ensureLiveContext, selectFamily, type Profile } from '@/services/apnaaApi';
import { AuthScene } from '@/features/auth/AuthScene';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { ThemeSwitch } from '@/components/navigation/FamilySidebar';
import './familyGate.css';

type Directory = { user: Profile; families: Profile[]; active?: Profile };
type OpenFamily = (id: string) => void;
const Home = createContext<(Directory & { active: Profile; openFamily: OpenFamily }) | null>(null);
export const useFamilyHome = () => useContext(Home);

export function FamilyGate({ children }: { children: ReactNode }) {
  const queries = useQueryClient();
  const [directory, setDirectory] = useState<Directory>();
  const [requested, request] = useState<{ id?: string }>({});
  const offline = useAppPreferences(state => state.simulatedOffline);
  useEffect(() => {
    if (!directory?.active || offline) return;
    let disposed = false;
    async function flush() {
      if (!navigator.onLine) return;
      try {
        if (await familyService.flushMessages() && !disposed) {
          useAppPreferences.getState().setPendingCount(0);
          useAppPreferences.getState().setNetworkSyncState('online');
          void queries.invalidateQueries({ queryKey: ['messages'] });
        }
      } catch { /* Retain unacknowledged messages for retry. */ }
    }
    void flush();
    window.addEventListener('online', flush);
    return () => { disposed = true; window.removeEventListener('online', flush); };
  }, [directory, offline, queries]);

  // The realtime endpoint requires a device bound to this session.
  useEffect(() => {
    if (!directory?.active) return;
    let disposed = false;
    let ws: WebSocket | undefined;
    let timer: number;
    let delay = 1500;
    function retry() {
      if (disposed) return;
      timer = window.setTimeout(connect, delay);
      delay = Math.min(30000, delay * 2);
    }
    async function connect() {
      try {
        await ensureLiveContext();
        if (disposed) return;
        const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(scheme + '//' + location.host + '/api/v1/ws');
        ws.onclose = retry;
        ws.onopen = () => { delay = 1500; };
        ws.onmessage = event => {
          if (disposed) return;
          const msg = JSON.parse(event.data);
          if (msg.type === 'sync') {
            void queries.invalidateQueries({ queryKey: ['messages'] });
            void queries.invalidateQueries({ queryKey: ['conversations'] });
          }
          if (msg.type === 'call' && msg.id) {
            void useCallStore.getState().handleCallEvent(msg.id, msg.state);
          }
        };
      } catch { retry(); }
    }
    void connect();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      ws?.close();
      if (useCallStore.getState().session) useCallStore.getState().endCall();
    };
  }, [directory, queries]);

  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const [user, families] = await Promise.all([apnaaApi.me(), apnaaApi.families()]);
      if (cancelled) return;
      const key = 'apnaa:family:' + user.id;
      let preferred = requested.id;
      try { preferred ??= localStorage.getItem(key) ?? undefined; } catch { /* Private tab */ }
      const active = families.find(f => f.id === preferred) ?? (families.length === 1 ? families[0] : undefined);
      try {
        if (active) localStorage.setItem(key, active.id);
        else localStorage.removeItem(key);
      } catch { /* The in-memory choice is sufficient for this tab. */ }
      selectFamily(user, active?.id ?? null);
      queries.clear();
      setDirectory({ user, families, active });
    }
    load().catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [requested, queries]);

  function openFamily(id?: string) {
    setDirectory(undefined);
    setFailed(false);
    request({ id });
  }

  if (directory?.active) {
    return <Home.Provider key={directory.active.id} value={{ ...directory, active: directory.active, openFamily }}>
      {children}
    </Home.Provider>;
  }
  if (!directory && !failed) return <main className="auth-loading" role="status">Opening your home…</main>;
  return <main className="auth-layout">
    <AuthScene room="together" />
    <section className="auth-panel">
      <header className="auth-tools"><ThemeSwitch /><SignOutButton className="auth-demo" /></header>
      <div className="auth-content">
        <div className="auth-ornament"><House size={26} /></div>
        {directory ? directory.families.length ? <>
          <h1>Choose your home</h1>
          <p className="auth-description">You can switch homes anytime in Settings.</p>
          <div className="family-choices">{directory.families.map(f =>
            <button key={f.id} onClick={() => openFamily(f.id)}><House />{f.name}<ArrowRight /></button>)}</div>
        </> : <Onboarding user={directory.user} openFamily={openFamily} /> : <>
          <h1>Couldn’t load your homes</h1>
          <button className="auth-primary" onClick={() => openFamily(requested.id)}>Try again</button>
        </>}
      </div>
    </section>
  </main>;
}

function Onboarding({ user, openFamily }: { user: Profile; openFamily: OpenFamily }) {
  const [mode, setMode] = useState<'create' | 'join'>(() =>
    new URLSearchParams(location.search).has('invite') ? 'join' : 'create');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function create() {
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(false);
    try { openFamily((await apnaaApi.createFamily(name.trim())).id); }
    catch { setError(true); setBusy(false); }
  }
  return <>
    <h1>Welcome to Apnaa</h1>
    <p className="auth-description">Start a family home or join the people who invited you.</p>
    <div className="family-options">
      <button disabled={busy} aria-pressed={mode === 'create'} onClick={() => setMode('create')}><House />Create a home</button>
      <button disabled={busy} aria-pressed={mode === 'join'} onClick={() => setMode('join')}><Users />Join a family</button>
    </div>
    {mode === 'create' ? <form onSubmit={e => { e.preventDefault(); void create(); }}>
      <div className="auth-field">
        <label htmlFor="home-name">Family name</label>
        <div className="auth-input"><House size={18} /><input id="home-name" required maxLength={80}
          placeholder="The Kulkarni–Mehta Household" value={name} onChange={e => setName(e.target.value)} /></div>
      </div>
      {error && <p role="alert" className="auth-error">Couldn’t confirm creation. Refresh to check your homes before trying again.</p>}
      <button type="submit" disabled={busy || !name.trim()} className="auth-primary">
        {busy ? 'Creating…' : 'Create family home'} <ArrowRight size={18} />
      </button>
    </form> : <Inbox userId={user.id} openFamily={openFamily} />}
  </>;
}

export function Inbox({ userId, openFamily }: { userId: string; openFamily: OpenFamily }) {
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ['invitations', userId], queryFn: apnaaApi.invitations, refetchInterval: 30000, retry: 1,
  });
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [copy, setCopy] = useState('');
  async function decide(id: string, decision: 'accept' | 'reject') {
    if (busy) return;
    setBusy(id);
    setNotice('');
    try {
      const invitation = await apnaaApi.decideInvitation(id, decision);
      if (decision === 'accept') return openFamily(invitation.family_id);
    } catch { setNotice('Couldn’t update that invitation. It may have expired.'); }
    await refetch();
    setBusy('');
  }
  return <section className="family-inbox">
    <strong>Your User ID</strong>
    <p>Share this ID with the family owner to receive an invitation.</p>
    <div><code>{userId}</code><button aria-label="Copy User ID" onClick={async () => {
      try { await navigator.clipboard.writeText(userId); setCopy('Copied'); }
      catch { setCopy('Select the ID to copy it manually.'); }
    }}>{copy === 'Copied' ? <Check /> : <Copy />}</button></div>
    <span role="status">{copy}</span>
    <div><strong>Invitations</strong><button disabled={isFetching} onClick={() => void refetch()}>
      <RefreshCw /> Refresh</button></div>
    {isError ? <p role="alert">Couldn’t load invitations. Try refreshing.</p> :
      !data ? <p>Checking invitations…</p> : !data.length && <p>No pending invitations yet.</p>}
    {data?.map(inv => <div key={inv.id} className="family-invite">
      <strong><Mail /> {inv.family_name || 'Family ' + inv.family_id.slice(0, 8)}</strong>
      <button disabled={!!busy} onClick={() => void decide(inv.id, 'reject')}>Decline</button>
      <button disabled={!!busy} onClick={() => void decide(inv.id, 'accept')}>Accept</button>
    </div>)}
    <p role="alert">{notice}</p>
  </section>;
}

export function FamilySwitcher() {
  const home = useFamilyHome();
  if (!home || home.families.length < 2) return null;
  return <label className="family-switch"><House size={20} /> Family home
    <select value={home.active.id} onChange={e => home.openFamily(e.target.value)}>
      {home.families.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
    </select>
  </label>;
}
