import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import type { createApnaaAuth } from '@/services/apnaaAuth';
import { ApiError, apnaaApi, setLiveSessionActive, type Account } from '@/services/apnaaApi';

type Client = ReturnType<typeof createApnaaAuth>;
type Session =
  | { kind: 'loading' | 'guest' | 'recovery' | 'demo' | 'unavailable' }
  | { kind: 'member'; name: string; account?: Account };

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const demoAvailable = !url && !key;
const demoKey = 'apnaa:preview';
const Context = createContext<{
  session: Session;
  client?: Client;
  demoAvailable: boolean;
  enterDemo: () => void;
  logout: () => Promise<void>;
  finishRecovery: () => void;
  error: string;
  clearError: () => void;
} | null>(null);

export function useAuth() {
  const value = useContext(Context);
  if (!value) throw new Error('Missing AuthProvider');
  return value;
}

function initialSession(): Session {
  if (!demoAvailable) return { kind: 'loading' };
  try {
    if (sessionStorage.getItem(demoKey) === 'yes') return { kind: 'demo' };
  } catch { /* A storage-restricted tab can still preview until refresh. */ }
  return { kind: 'guest' };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>(initialSession);
  const [error, setError] = useState('');
  const client = useRef<Client | undefined>(undefined);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queries = useQueryClient();
  const channel = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (demoAvailable || typeof BroadcastChannel === 'undefined') return;
    const events = new BroadcastChannel('apnaa-session');
    channel.current = events;
    events.onmessage = () => window.dispatchEvent(new Event('apnaa:check-session'));
    return () => { events.close(); channel.current = null; };
  }, []);

  useEffect(() => {
    if (demoAvailable) return;
    let disposed = false;
    const callback = location.pathname === '/auth/callback';
    function fail(message: string) {
      if (disposed) return;
      setError(message);
      setSession({ kind: 'guest' });
    }
    async function start() {
      if (!url || !key) return fail('Account setup is incomplete. Please contact the site administrator.');
      // Start the session request while the provider SDK downloads.
      const profile = callback ? null : apnaaApi.me(true).catch(async error => {
        if (error instanceof ApiError && error.status < 500) throw error;
        await new Promise(resolve => setTimeout(resolve, 1200));
        if (disposed) throw error;
        return apnaaApi.me(true);
      }).then(
        user => ({ user }), error => ({ error }),
      );
      const { createApnaaAuth } = await import('@/services/apnaaAuth');
      if (disposed) return;
      client.current = createApnaaAuth((name, recovering, account) => {
        if (disposed) return;
        setError('');
        if (!recovering) channel.current?.postMessage('sign-in');
        setSession(recovering ? { kind: 'recovery' } : { kind: 'member', name, account });
      }, () => fail('We couldn’t start your Apnaa session. Check your connection and sign in again.'));

      if (callback) {
        const code = new URLSearchParams(location.search).get('code');
        if (!code) return fail('The sign-in link is missing or has expired.');
        try {
          await client.current.complete(code);
        } catch {
          fail('This link could not be verified. Request a new link and open it in the original tab.');
        }
        return;
      }
      try {
        const result = await profile;
        if (!result || disposed) return;
        if ('error' in result) throw result.error;
        // Start the directory request alongside the signed-in UI download.
        if (!result.user.families) void queries.prefetchQuery({
          queryKey: ['initial-families', result.user.id], queryFn: apnaaApi.families, retry: false,
        });
        setSession({ kind: 'member', name: result.user.name, account: result.user });
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) fail('');
        else setSession({ kind: 'unavailable' });
      }
    }
    start().catch(() => fail('Account services could not start. Check the sign-in configuration.'));
    return () => {
      disposed = true;
      client.current?.dispose();
      client.current = undefined;
    };
  }, []);

  useEffect(() => {
    if (session.kind !== 'member') {
      setLiveSessionActive(false);
      return;
    }
    setLiveSessionActive(true);
    let disposed = false;
    function expired() {
      if (disposed) return;
      queries.clear();
      setSession({ kind: 'guest' });
      setError('Your session expired. Please sign in again.');
    }
    let checkedAt = Date.now();
    let checking = false;
    async function check(event: Event) {
      if (checking || disposed) return;
      if (event.type === 'focus' && (document.hidden || Date.now() - checkedAt < 300_000)) return;
      checking = true;
      try {
        const account = await apnaaApi.me();
        if (disposed) return;
        if (session.kind === 'member' && session.account &&
          (session.account.id !== account.id || session.account.expires !== account.expires)) {
          location.reload();
          return;
        }
        checkedAt = Date.now();
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) expired();
      } finally {
        checking = false;
      }
    }
    // An idle tab must not keep the database awake. Recheck when the user returns.
    window.addEventListener('apnaa:expired', expired);
    window.addEventListener('apnaa:check-session', check);
    window.addEventListener('focus', check);
    return () => {
      disposed = true;
      window.removeEventListener('apnaa:expired', expired);
      window.removeEventListener('apnaa:check-session', check);
      window.removeEventListener('focus', check);
    };
  }, [session, queries]);

  const clearError = () => setError('');
  function enterDemo() {
    if (!demoAvailable) return;
    try { sessionStorage.setItem(demoKey, 'yes'); } catch { /* memory only */ }
    setSession({ kind: 'demo' });
  }
  async function logout() {
    if (session.kind === 'demo') {
      try { sessionStorage.removeItem(demoKey); } catch { /* memory only */ }
    } else {
      await client.current?.logout();
      channel.current?.postMessage('sign-out');
    }
    queries.clear();
    setSession({ kind: 'guest' });
    clearError();
    navigate('/login', { replace: true });
  }

  // Do not carry the one-time code into browser history or a retry link.
  useEffect(() => {
    if (pathname === '/auth/callback' && session.kind !== 'loading') {
      navigate(session.kind === 'recovery' ? '/reset-password' : session.kind === 'member' ? '/' : '/login',
        { replace: true });
    }
  }, [session.kind, pathname, navigate]);

  return <Context.Provider value={{
    session, client: client.current, demoAvailable, enterDemo, logout, error, clearError,
    finishRecovery: () => {
      channel.current?.postMessage('recovery');
      setSession({ kind: 'guest' });
    },
  }}>{children}</Context.Provider>;
}

