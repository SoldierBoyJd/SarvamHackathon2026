import { createClient } from '@supabase/supabase-js';
import { ApiError, apnaaApi, type Account } from './apnaaApi';

/** Instantiate once at the live application's root, including redirect routes. */
export function createApnaaAuth(
  onSession: (name: string, recovering: boolean, account?: Account) => void,
  onError: (error: unknown) => void,
) {
  const memory = new Map<string, string>();
  const { auth } = createClient(
    import.meta.env.VITE_SUPABASE_URL,
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    {
      auth: {
        flowType: 'pkce',
        detectSessionInUrl: false,
        autoRefreshToken: false,
        storage: {
          // Only the one-time PKCE verifier needs to survive a same-tab redirect.
          getItem: key => key.endsWith('-code-verifier')
            ? sessionStorage.getItem(key) : memory.get(key) ?? null,
          setItem(key, value) {
            if (key.endsWith('-code-verifier')) sessionStorage.setItem(key, value);
            else memory.set(key, value);
          },
          removeItem(key) {
            memory.delete(key);
            if (key.endsWith('-code-verifier')) sessionStorage.removeItem(key);
          },
        },
      },
    },
  );
  const redirectTo = new URL('/auth/callback', location.origin).href;
  let pending = Promise.resolve();
  let lastToken: string | undefined;
  let recovering = false;
  const { data } = auth.onAuthStateChange((event, session) => {
    if (event === 'TOKEN_REFRESHED' || !session || session.access_token === lastToken) return;
    pending = pending.then(async () => {
      // Events can come from another tab. Only the tab holding the provider
      // session should exchange a token or respond to a recovery link.
      const local = await auth.getSession();
      if (local.data.session?.access_token !== session.access_token || session.access_token === lastToken) return;
      lastToken = session.access_token;
      if (event === 'PASSWORD_RECOVERY') {
        recovering = true;
        onSession('', true);
      }
      // A recovery token never creates an app session, even on refresh.
      if (recovering) return;
      const meta = session.user.user_metadata;
      const user = await apnaaApi.exchange(session.access_token,
        typeof meta.apnaa_username === 'string' ? meta.apnaa_username.slice(0, 24) : undefined,
        meta.apnaa_discoverable === true);
      const fullName = session.user.user_metadata.full_name;
      const name = typeof fullName === 'string' ? fullName.trim().slice(0, 80) : '';
      if (!user.name && name) await apnaaApi.rename(name).catch(() => undefined);
      onSession(user.name || name, false, { ...user, name: user.name || name });
    }).catch(error => {
      lastToken = undefined;
      onError(error);
    });
  });

  async function clearProvider() {
    const { error } = await auth.signOut({ scope: 'local' });
    if (error) throw error;
    lastToken = undefined;
    recovering = false;
  }

  return {
    async signUp(email: string, password: string, fullName: string, username: string, discoverable: boolean) {
      const { data, error } = await auth.signUp({
        email, password, options: { emailRedirectTo: redirectTo, data: { full_name: fullName, apnaa_username: username, apnaa_discoverable: discoverable } },
      });
      if (error) throw error;
      await pending;
      return !data.session;
    },
    async signIn(email: string, password: string) {
      const { error } = await auth.signInWithPassword({ email, password });
      if (error) throw error;
      await pending;
    },
    async google() {
      const { error } = await auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
      if (error) throw error;
    },
    async complete(code: string) {
      const { error } = await auth.exchangeCodeForSession(code);
      if (error) throw error;
      await pending;
    },
    async requestReset(email: string) {
      const { error } = await auth.resetPasswordForEmail(email, { redirectTo });
      if (error) throw error;
    },
    async updatePassword(password: string) {
      if (!recovering) throw new Error('invalid_recovery');
      const { data } = await auth.getSession();
      if (!data.session) throw new Error('expired_recovery');
      // Invalidate durable app sessions before committing a new provider password.
      await apnaaApi.revokeSessions(data.session.access_token);
      const { error } = await auth.updateUser({ password });
      if (error) throw error;
      await clearProvider();
    },
    async logout() {
      await pending;
      if (!recovering) {
        try {
          await apnaaApi.logout();
        } catch (error) {
          if (!(error instanceof ApiError && error.status === 401)) throw error;
        }
      }
      // The server cookie has already been revoked, even if Supabase is offline.
      await clearProvider().catch(() => {
        memory.clear();
        lastToken = undefined;
        recovering = false;
      });
    },
    dispose() {
      data.subscription.unsubscribe();
      void auth.dispose();
    },
  };
}
