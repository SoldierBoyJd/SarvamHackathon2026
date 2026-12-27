import { LogOut } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from './AuthProvider';

export function SignOutButton({ className }: { className?: string }) {
  const { session, logout } = useAuth();
  const [status, setStatus] = useState<'ready' | 'busy' | 'error'>('ready');
  async function signOut() {
    setStatus('busy');
    try { await logout(); }
    catch { setStatus('error'); }
  }
  return <button type="button" className={className} disabled={status === 'busy'} onClick={signOut}>
    <LogOut size={17} />
    {status === 'error' ? 'Retry sign out' : status === 'busy' ? 'Signing out…' : session.kind === 'demo' ? 'Exit demo' : 'Sign out'}
  </button>;
}

