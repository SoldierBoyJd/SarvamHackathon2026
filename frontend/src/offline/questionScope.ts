import type { Profile } from '@/services/apnaaApi';

// Only ciphertext and timeline metadata go into IndexedDB. The reader
// never restores an authenticated session or replays a cached API response.
const current = 'apnaa:offline-questions';
type Scope = { user: string; family: string; expires: number };
export const questionKey = (scope: Scope) => scope.user + ':' + scope.family;

export function currentQuestions(): Scope | undefined {
  try {
    const raw = localStorage.getItem(current);
    if (!raw) return;
    const scope: Scope = JSON.parse(raw);
    if (scope.user && scope.family && scope.expires > Date.now()) return scope;
  } catch { /* Storage may be blocked. */ }
}

export function selectQuestions(user?: Profile, family?: string) {
  try {
    const previous = currentQuestions();
    const expires = Date.parse(user?.expires ?? '');
    if (user && family && expires > Date.now()) {
      localStorage.setItem(current, JSON.stringify({user:user.id, family, expires}));
      if (previous?.user === user.id && previous.family === family) return;
    } else localStorage.removeItem(current);
    if (previous) void import('./database/familyDb').then(({familyDb}) => {
      const active = currentQuestions();
      if (!active || questionKey(previous) !== questionKey(active))
        return familyDb.questionCopies.delete(questionKey(previous));
    }).catch(() => {});
  } catch { /* The connected view still works. */ }
}
