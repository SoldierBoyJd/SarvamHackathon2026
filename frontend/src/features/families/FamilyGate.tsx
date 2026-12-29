import { setActiveEncryptionFamily, syncFamilyKeys } from '@/crypto/e2eeAdapter';
import { JoinPanel, Discovery } from './Invitations';
import { pendingInvite, rememberInvite } from './inviteLink';
import { useCallStore } from '@/features/calls/callStore';
import { useToastStore } from '@/components/feedback/Toast';
import { useNavigate } from 'react-router-dom';
import { useAppPreferences } from '@/offline/queue/syncStore';
import { selectQuestions } from '@/offline/questionScope';
import { familyService } from '@/services/familyService';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, House, Users } from 'lucide-react';
import { apnaaApi, ensureLiveContext, selectFamily, type Account, type Profile } from '@/services/apnaaApi';
import { AuthScene } from '@/features/auth/AuthScene';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { ThemeSwitch } from '@/components/navigation/FamilySidebar';
import './familyGate.css';

type Directory = { user: Account; families: Profile[]; active?: Profile };
type OpenFamily = (id?: string) => void;
const Home = createContext<(Directory & {
  active: Profile;
  online?: ReadonlySet<string>;
  openFamily: OpenFamily;
  onSaved: (u: Account) => void;
  onRenamed: (family: Profile) => void;
}) | null>(null);
export const useFamilyHome = () => useContext(Home);

export function FamilyGate({ children, account }: { children: ReactNode; account?: Account }) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    if (import.meta.env.PROD) void navigator.serviceWorker.register('/sw.js', {scope:'/'}).catch(() => {});
    const openMessage = (event: MessageEvent) => {
      if (event.data?.type === 'open-reminder' && ['/','/roots','/memories','/calls','/activities','/together'].includes(event.data.path)) {
        navigate(event.data.path);
      }
      if (event.data?.type === 'open-message' && typeof event.data.thread === 'string') {
        navigate('/conversations?thread=' + encodeURIComponent(event.data.thread));
      }
    };
    navigator.serviceWorker.addEventListener('message', openMessage);
    return () => navigator.serviceWorker.removeEventListener('message', openMessage);
  }, [navigate]);
  const queries = useQueryClient();
  const [online, setOnline] = useState<ReadonlySet<string>>();
  const [directory, setDirectory] = useState<Directory>();
  // Reuse the session profile on first load. Family changes request a fresh one.
  const [requested, request] = useState<{ id?: string; account?: Account }>({ account });
  const offline = useAppPreferences(state => state.simulatedOffline);
  useEffect(() => {
    if (!directory?.active || offline) return;
    let disposed = false;
    async function flush() {
      if (!navigator.onLine) return;
      try {
        await syncFamilyKeys().catch(() => false);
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
  }, [directory?.active?.id, directory?.user.id, offline, queries]);

  // Invitation updates are available before a first home or device exists.
  useEffect(() => {
    setOnline(undefined);
    if (!directory) return;
    const family = directory.active?.id;
    let disposed = false;
    let ws: WebSocket | undefined;
    let timer: number;
    let delay = 1500;
    let reconnecting = false;
    let refresh = 0;
    async function refreshDirectory() {
      const version = ++refresh;
      const families = await apnaaApi.families();
      if (disposed || version !== refresh) return;
      const active = families.find(f => f.id === directory?.active?.id);
      if (directory?.active && !active) {
        openFamily();
        return;
      }
      setDirectory(prev => prev && { ...prev, families, active });
    }
    function onKeysReady(event: Event) {
      if (!family || disposed) return;
      if (event instanceof StorageEvent ? event.key !== 'apnaa:e2ee:keys:' + family :
          (event as CustomEvent).detail !== family) return;
      for (const key of ['messages', 'memories', 'activities', 'together-events', 'roots']) {
        void queries.invalidateQueries({ queryKey: [key] });
      }
    }
    window.addEventListener('apnaa:keys-ready', onKeysReady);
    window.addEventListener('storage', onKeysReady);
    function reportVisibility() {
      if (family && ws?.readyState === WebSocket.OPEN)
        ws.send(document.hidden ? 'away' : 'active');
    }
    function onVisibility() {
      if (document.hidden) reportVisibility();
      else if (ws?.readyState === WebSocket.OPEN && Date.now() - lastFrame > 55000) {
        setOnline(undefined);
        ws.close();
      } else reportVisibility();
    }
    function onOffline() {
      setOnline(undefined);
      ws?.close();
    }
    function onFocus() {
      if (ws?.readyState === WebSocket.OPEN && Date.now() - lastFrame < 55000) return;
      recover();
    }
    function recover() {
      if (!disposed && directory?.active && !useCallStore.getState().session)
        void useCallStore.getState().handleCallEvent();
    }
    function leave() {
      if (family && ws?.readyState === WebSocket.OPEN) ws.send('away');
      if (useCallStore.getState().session) useCallStore.getState().endCall();
    }
    let lastFrame = 0;
    const inbox = window.setInterval(() => {
      if (disposed || document.hidden || !navigator.onLine) return;
      if (ws?.readyState === WebSocket.OPEN) {
        // The server sends a database-free heartbeat every 20s.
        if (Date.now() - lastFrame > 55000) ws.close();
        return;
      }
      recover();
    }, 15000);
    window.addEventListener('online', recover);
    window.addEventListener('offline', onOffline);
    window.addEventListener('pageshow', onVisibility);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pagehide', leave);
    function retry() {
      if (disposed) return;
      timer = window.setTimeout(connect, delay);
      delay = Math.min(30000, delay * 2);
    }
    async function connect() {
      try {
        if (directory?.active) await ensureLiveContext();
        if (disposed) return;
        const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(scheme + '//' + location.host + '/api/v1/ws' +
          (family ? '?family=' + encodeURIComponent(family) : ''));
        ws.onclose = event => {
          if (disposed) return;
          setOnline(undefined);
          // A removed member loses access to the family socket immediately,
          // before the usual directory event can reach that connection.
          if (family && event.code === 1008) void refreshDirectory().catch(() => undefined);
          if (event.code === 1008) window.dispatchEvent(new Event('apnaa:check-session'));
          reconnecting = true;
          retry();
        };
        ws.onopen = () => {
          if (disposed) return;
          lastFrame = Date.now();
          delay = 1500;
          reportVisibility();
          if (reconnecting) {
            void refreshDirectory().catch(() => undefined);
            if (directory?.active) void syncFamilyKeys(true).catch(() => undefined);
            for (const key of ['members','invitations','requests','manage','call-history','messages','conversations','roots','activities']) {
              void queries.invalidateQueries({ queryKey: [key] });
            }
          }
          recover();
        };
        ws.onmessage = event => {
          if (disposed) return;
          lastFrame = Date.now();
          const msg = JSON.parse(event.data);
          if (msg.type === 'heartbeat') reportVisibility();
          if (msg.type === 'presence' && msg.family === family && Array.isArray(msg.online)) {
            setOnline(new Set<string>(msg.online));
          }
          if (msg.type === 'activities' && msg.family === family)
            void queries.invalidateQueries({ queryKey: ['activities'] });
          if (msg.type === 'families') void refreshDirectory().catch(() => undefined);
          if (msg.type === 'roots' && msg.family === directory?.active?.id)
            void queries.invalidateQueries({queryKey: ['roots', msg.family]});
          if (msg.type === 'invitations') {
            for (const key of ['requests','invitations','manage','members','conversations']) {
              void queries.invalidateQueries({ queryKey: [key] });
            }
            if (directory?.active) void syncFamilyKeys(true).catch(() => undefined);
          }
          if (msg.type === 'keys' && directory?.active) {
            void syncFamilyKeys(true).catch(() => undefined);
          }
          if (msg.type === 'message' || msg.type === 'sync') {
            const thread = typeof msg.thread === 'string' ? msg.thread : undefined;
            void queries.invalidateQueries({ queryKey: thread ? ['messages', thread] : ['messages'] });
            const chats = queries.getQueryData<{id:string}[]>(['conversations']);
            if (!thread || !chats?.some(chat => chat.id === thread))
              void queries.invalidateQueries({ queryKey: ['conversations'] });
            const viewing = location.pathname === '/conversations' &&
              new URLSearchParams(location.search).get('thread') === msg.thread;
            if (msg.type === 'message' && !viewing && document.visibilityState === 'visible') {
              useToastStore.getState().pushToast('New family message', 'info');
            }
          }
          if (msg.type === 'call' && msg.id) {
            void queries.invalidateQueries({queryKey:['call-history']});
            void useCallStore.getState().handleCallEvent(msg.id, msg.state);
          }
        };
      } catch { retry(); }
    }
    void connect();
    return () => {
      disposed = true;
      window.clearInterval(inbox);
      window.removeEventListener('apnaa:keys-ready', onKeysReady);
      window.removeEventListener('storage', onKeysReady);
      window.removeEventListener('online', recover);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('pageshow', onVisibility);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pagehide', leave);
      window.clearTimeout(timer);
      ws?.close();
      useCallStore.getState().endCall();
    };
  }, [directory?.user.id, directory?.active?.id, queries]);

  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const [user, families] = await Promise.all([
        requested.account ?? apnaaApi.me(),
        requested.account ? requested.account.families ?? queries.fetchQuery({
          queryKey: ['initial-families', requested.account.id], queryFn: apnaaApi.families, retry: false,
        }) : apnaaApi.families(),
      ]);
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
      selectQuestions(user, active?.id);
      setActiveEncryptionFamily(active?.id ?? null);
      queries.removeQueries({ predicate: q => q.queryKey[0] !== 'requests' });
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

  const [reviewed, setReviewed] = useState(false);
  const [token, setToken] = useState(pendingInvite);
  function dismiss() { setReviewed(true); rememberInvite(''); setToken(''); }
  function onSaved(user: Account) { setDirectory(prev => prev && { ...prev, user }); }
  function onRenamed(family: Profile) {
    setDirectory(prev => prev && {
      ...prev,
      families: prev.families.map(f => f.id === family.id ? family : f),
      active: prev.active?.id === family.id ? family : prev.active,
    });
  }
  const { data: statuses } = useQuery({
    queryKey: ['requests', directory?.user.id], queryFn: apnaaApi.requests, enabled: !!directory,
  });
  useEffect(() => {
    if (!directory || !statuses) return;
    const key = 'apnaa:waiting:' + directory.user.id;
    try {
      const waiting = localStorage.getItem(key);
      const result = statuses.find(item => item.id === waiting);
      if (!result || result.state === 'pending') return;
      localStorage.removeItem(key);
      if (result.family_id) openFamily(result.family_id);
    } catch { /* Users can also enter from the inbox. */ }
  }, [directory, statuses]);

  if (directory && token) return <main className="auth-layout">
    <AuthScene room="together" />
    <section className="auth-panel"><div className="auth-content">
      <h1>Join a family</h1>
      <JoinPanel user={directory.user} openFamily={openFamily} token={token} onDone={dismiss} />
      <button className="auth-demo" onClick={dismiss}>Close invitation</button>
    </div></section>
  </main>;
  if (directory?.active) {
    return <Home.Provider key={directory.active.id} value={{ ...directory, active: directory.active, online, openFamily, onSaved, onRenamed }}>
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
        </> : <><Onboarding joining={reviewed} user={directory.user} openFamily={openFamily} />
          <details className="invite-ui"><summary>Username &amp; invitation preferences</summary>
            <Discovery user={directory.user} onSaved={onSaved} /></details></> : <>
          <h1>Couldn’t load your homes</h1>
          <button className="auth-primary" onClick={() => openFamily(requested.id)}>Try again</button>
        </>}
      </div>
    </section>
  </main>;
}

export function Onboarding({ user, openFamily, additional, joining }: { user: Account; openFamily: OpenFamily; additional?: boolean; joining?: boolean }) {
  const [mode, setMode] = useState<'create' | 'join'>(() =>
    joining || new URLSearchParams(location.search).has('invite') ? 'join' : 'create');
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
    {!additional && <><h1>Welcome to Apnaa</h1>
    <p className="auth-description">Start a family home or join the people who invited you.</p>
    <div className="family-options">
      <button disabled={busy} aria-pressed={mode === 'create'} onClick={() => setMode('create')}><House />Create a home</button>
      <button disabled={busy} aria-pressed={mode === 'join'} onClick={() => setMode('join')}><Users />Join a family</button>
    </div></>}
    {additional || mode === 'create' ? <form onSubmit={e => { e.preventDefault(); void create(); }}>
      <div className="auth-field">
        <label htmlFor="home-name">Family name</label>
        <div className="auth-input"><House size={18} /><input id="home-name" required maxLength={80}
          placeholder="The Kulkarni–Mehta Household" value={name} onChange={e => setName(e.target.value)} /></div>
      </div>
      {error && <p role="alert" className="auth-error">Couldn’t confirm creation. Refresh to check your homes before trying again.</p>}
      <button type="submit" disabled={busy || !name.trim()} className="auth-primary">
        {busy ? 'Creating…' : 'Create family home'} <ArrowRight size={18} />
      </button>
    </form> : <JoinPanel user={user} openFamily={openFamily} />}
  </>;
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
