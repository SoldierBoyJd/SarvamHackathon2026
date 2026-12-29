import { ApiError, apnaaApi } from '@/services/apnaaApi';
import { parseInvite, rememberInvite } from '@/features/families/inviteLink';
import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { AuthPage } from '@/features/auth/AuthPage';

const Rooms = lazy(() => import('./Rooms'));
const DemoPicker = lazy(() => import('@/demo/DemoPicker'));

function CaptureInvitation() {
  const { pathname, hash } = useLocation();
  const token = parseInvite(location.origin + pathname + hash, location.origin);
  const [status, setStatus] = React.useState<'opening'|'ready'|'closed'|'failed'>('opening');
  const opening = React.useRef<ReturnType<typeof apnaaApi.openInvite> | null>(null);
  React.useEffect(() => {
    if (!token) { setStatus('closed'); return; }
    let cancelled = false;
    // Reuse the same in-flight claim during React's development effect replay.
    opening.current ??= apnaaApi.openInvite(token);
    opening.current.then(({ receipt }) => {
      if (cancelled) return;
      rememberInvite(receipt);
      setStatus('ready');
    }).catch(error => {
      if (!cancelled) setStatus(error instanceof ApiError && error.status === 410 ? 'closed' : 'failed');
    });
    return () => { cancelled = true; };
  }, [token]);
  if (status === 'ready') return <Navigate replace to="/family?invite=1" />;
  return <main className="auth-loading"><div className="max-w-md px-6 text-center" role="status">
    {status === 'opening' ? 'Opening your invitation…' : <>
      <p>{status === 'closed' ? 'This invitation has already been opened or expired. Ask for a new one.' :
        'Couldn’t open your invitation. Check your connection and try again.'}</p>
      {status === 'failed' && <button className="auth-primary mt-4" onClick={() => location.reload()}>Try again</button>}
      <a className="auth-primary mt-4" href="/">Return to Apnaa</a>
    </>}
  </div></main>;
}

function SessionRoutes() {
  const { session } = useAuth();
  const { pathname, search, hash, state } = useLocation();
  if (pathname.replace(/\/+$/, '') === '/demo') return <Suspense fallback={<main className="auth-loading">Opening the demo…</main>}><DemoPicker /></Suspense>;
  if (session.kind === 'demo' && /^\/(join|login|signup|forgot-password|reset-password|check-email)(\/|$)/.test(pathname))
    return <Navigate replace to="/demo"/>;
  if (/^\/join(?:\/[^/]+)?$/.test(pathname)) return <CaptureInvitation key={pathname + hash} />;
  const preview = pathname === '/login' || pathname === '/signup';
  if (session.kind === 'unavailable') {
    return <main className="auth-loading">
      <div className="px-6 text-center" role="alert">
        <p>We couldn’t reach Apnaa.</p>
        <a className="auth-primary mt-4" href="/demo">Explore demo</a>
        <a className="auth-primary mt-4" href="/offline.html">Read saved questions</a>
        <button type="button" className="auth-primary mt-4" onClick={() => location.reload()}>Try again</button>
      </div>
    </main>;
  }
  if ((session.kind === 'loading' && !preview) || pathname === '/auth/callback') {
    return <main className="auth-loading" role="status">Opening Apnaa…</main>;
  }
  if (session.kind === 'recovery' && pathname !== '/reset-password') {
    return <Navigate replace to="/reset-password"/>;
  }
  const from = state?.from;
  const destination = typeof from === 'string' &&
    /^\/(?:conversations|calls|memories|activities|together|family|roots|ai-companion|settings)?(?:[?#]|$)/.test(from) ? from : '/';
  const rooms = <Suspense fallback={<main className="auth-loading" role="status">Opening Apnaa…</main>}>
    <Rooms member={session.kind === 'member'} account={session.kind === 'member' ? session.account : undefined} />
  </Suspense>;
  return <Routes>
    {(['login', 'signup', 'forgot-password', 'check-email', 'reset-password'] as const).map(page =>
      <Route key={page} path={'/' + page} element={session.kind === 'member'
        ? <Navigate to={destination} replace /> : <AuthPage page={page} />} />)}
    <Route path="/register" element={<Navigate to="/signup" replace />} />
    <Route path="/sign-in" element={<Navigate to="/login" replace />} />
    <Route path="/sign-up" element={<Navigate to="/signup" replace />} />
    <Route path="*" element={session.kind === 'member' || session.kind === 'demo' ? rooms :
      <Navigate to="/login" state={{ from: pathname + search + hash }} replace />} />
  </Routes>;
}

export function AppRouter() {
  return <BrowserRouter><AuthProvider><SessionRoutes /></AuthProvider></BrowserRouter>;
}
