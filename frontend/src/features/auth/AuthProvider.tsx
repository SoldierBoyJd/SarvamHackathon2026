import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import type { createApnaaAuth } from '@/services/apnaaAuth';
import { setLiveSessionActive } from '@/services/apnaaApi';

type Client = ReturnType<typeof createApnaaAuth>;
type Session =
  | { kind: 'loading' | 'guest' | 'recovery' | 'demo' }
  | { kind: 'member'; name: string };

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
      const [{ createApnaaAuth }, { apnaaApi, ApiError }] = await Promise.all([
        import('@/services/apnaaAuth'), import('@/services/apnaaApi'),
      ]);
      if (disposed) return;
      client.current = createApnaaAuth((name, recovering) => {
        if (disposed) return;
        setError('');
        setSession(recovering ? { kind: 'recovery' } : { kind: 'member', name });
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
        const profile = await apnaaApi.me();
        if (!disposed) setSession({ kind: 'member', name: profile.name });
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) fail('');
        else fail('We couldn’t reach the Apnaa server. Check your connection and try again.');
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
    let ws: WebSocket | null = null;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    try {
      ws = new WebSocket(`${proto}//${location.host}/api/v1/ws`);
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as { type?: string; id?: string; state?: string };
          if (msg.type === 'sync') {
            void queries.invalidateQueries({ queryKey: ['messages'] });
            void queries.invalidateQueries({ queryKey: ['conversations'] });
          } else if (msg.type === 'call' && msg.id && msg.state === 'incoming') {
            void import('@/features/calls/callStore').then(({ useCallStore }) => {
              void useCallStore.getState().receiveIncomingCall(msg.id!);
            });
          }
        } catch { /* ignore malformed ws frame */ }
      };
    } catch { /* ignore ws unavailability */ }
    async function check() {
      if (document.hidden) return;
      const { apnaaApi, ApiError } = await import('@/services/apnaaApi');
      try {
        await apnaaApi.me();
      } catch (e) {
        if (!disposed && e instanceof ApiError && e.status === 401) {
          queries.clear();
          setSession({ kind: 'guest' });
          setError('Your session expired. Please sign in again.');
        }
      }
    }
    const timer = window.setInterval(check, 60_000);
    window.addEventListener('focus', check);
    return () => {
      disposed = true;
      ws?.close();
      window.clearInterval(timer);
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
    finishRecovery: () => setSession({ kind: 'guest' }),
  }}>{children}</Context.Provider>;
}

