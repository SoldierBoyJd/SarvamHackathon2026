import { pendingInvite } from '@/features/families/inviteLink';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, Check, DoorOpen, Eye, EyeOff, KeyRound, LoaderCircle,
  LockKeyhole, Mail, MailCheck, Sprout, UserRound,
} from 'lucide-react';
import { ThemeSwitch } from '@/components/navigation/ThemeSwitch';
import { useAuth } from './AuthProvider';
import { AuthScene } from './AuthScene';
import './auth.css';

const pages = {
  login: ['Welcome back', 'Sign in to your family space.', 'Sign in'],
  signup: ['Create your account', 'Make a home for your family’s stories.', 'Create account'],
  'forgot-password': ['Forgot your password?', 'Enter your email and we’ll send you a reset link.', 'Send reset link'],
  'reset-password': ['Set a new password', 'Submitting signs you out of Apnaa on all devices. Choose a new password.', 'Update password'],
  'check-email': ['Check your inbox', '', ''],
};

type Page = keyof typeof pages;
const googleEnabled = import.meta.env.VITE_SUPABASE_GOOGLE_ENABLED === 'true';
const offline = 'Account services aren’t connected in this preview. You can explore the demo without entering any details.';

function describeError(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : '';
  switch (code) {
    case 'invalid_credentials': return 'The email or password didn’t match. Please try again.';
    case 'email_not_confirmed': return 'Confirm your email before signing in. Check your inbox for the link.';
    case 'weak_password': return 'Try a longer password with a mix of letters, numbers and symbols.';
    case 'same_password': return 'Please choose a different password.';
    case 'email_address_invalid': return 'Enter a valid email address.';
    case 'user_already_exists': return 'Unable to create this account. Try signing in or resetting your password.';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit': return 'Please wait a minute before trying again.';
    case 'provider_disabled': return 'Google sign-in is unavailable. Please use your email.';
    default: return 'We couldn’t complete that request. Check your connection and try again.';
  }
}

function PasswordField({ confirm, existing }: { confirm?: boolean; existing?: boolean }) {
  const [show, setShow] = useState(false);
  const label = confirm ? 'Confirm password' : 'Password';
  const id = confirm ? 'confirmation' : 'password';
  return <div className="auth-field">
    <label htmlFor={id}>{label}</label>
    <div className="auth-input">
      <LockKeyhole size={18} />
      <input id={id} name={id} type={show ? 'text' : 'password'} required
        placeholder={confirm ? 'Repeat your password' : existing ? 'Enter your password' : 'At least 8 characters'}
        minLength={existing ? undefined : 8} autoComplete={existing ? 'current-password' : 'new-password'} />
      <button type="button" onClick={() => setShow(!show)}
        aria-label={(show ? 'Hide ' : 'Show ') + (confirm ? 'password confirmation' : 'password')}>
        {show ? <EyeOff size={19}/> : <Eye size={19}/>}
      </button>
    </div>
  </div>;
}

function AuthForm({ page }: { page: Page }) {
  const { session, client, demoAvailable, error, clearError, finishRecovery, logout } = useAuth();
  const { state } = useLocation();
  const navigate = useNavigate();
  const [pending, setPending] = useState<'form' | 'google' | null>(null);
  const [failure, setFailure] = useState('');
  const [suggestion, suggest] = useState('');
  const [username, edit] = useState<string>();
  const [suffix] = useState(() => String(Math.floor(100 + Math.random() * 900)));
  const signup = page === 'signup';
  const login = page === 'login';
  const reset = page === 'reset-password';
  const sent = page === 'check-email';
  const expired = reset && session.kind !== 'recovery';
  const [title, description, action] = pages[page];
  const next = { from: state?.from };

  useEffect(() => {
    document.title = title + ' · Apnaa';
    window.scrollTo(0, 0);
    return () => { document.title = 'Apnaa — Private Digital Family Home'; };
  }, [title]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email') ?? '').trim();
    const password = String(data.get('password') ?? '');
    const name = String(data.get('fullName') ?? '').trim();
    clearError();
    setFailure('');
    if (signup && !name) return setFailure('Enter your name.');
    if ((signup || reset) && password !== data.get('confirmation')) return setFailure('The two passwords don’t match.');
    if (!client) return setFailure(demoAvailable ? offline : 'Account services are unavailable. Please try again later.');
    setPending('form');
    try {
      if (login) {
        await client.signIn(email, password);
      } else if (signup) {
        if (await client.signUp(email, password, name, String(data.get('handle')), data.has('discoverable'))) {
          navigate('/check-email', { state: { ...next, purpose: 'signup' } });
        }
      } else if (reset) {
        await client.updatePassword(password);
        finishRecovery();
        navigate('/login', { replace: true, state: { changed: true } });
      } else {
        await client.requestReset(email);
        navigate('/check-email', { state: { ...next, purpose: 'reset' } });
      }
    } catch (e) {
      setFailure(describeError(e));
    } finally {
      setPending(null);
    }
  }

  async function google() {
    if (!client || pending) return;
    clearError();
    setFailure('');
    setPending('google');
    try { await client.google(); }
    catch (e) { setFailure(describeError(e)); setPending(null); }
  }

  const Icon = sent ? MailCheck : reset || page === 'forgot-password' ? KeyRound : Sprout;
  return <div className="auth-content">
    <div className="auth-ornament" aria-hidden="true"><Icon size={28} strokeWidth={1.55} /></div>
    <h1>{expired ? 'Request a fresh link' : title}</h1>
    {sent || expired ? <>
      <p className="auth-description">
        {expired ? 'This page needs a valid password reset link. Request one and open it in the same tab.'
          : state?.purpose === 'reset' ? 'If an account matches that email, you’ll receive a password reset link. Open it in this tab.'
          : 'Open the confirmation link in this tab to finish setting up your account.'}
      </p>
      {expired && <Link className="auth-primary" to="/forgot-password">Request reset link <ArrowRight size={18}/></Link>}
      {sent && <p className="auth-footnote">No email yet? Check your spam folder or <Link
        to={state?.purpose === 'reset' ? '/forgot-password' : '/signup'} state={next}>try again</Link>.</p>}
    </> : <>
      <p className="auth-description">{description}</p>
      {pendingInvite() && <p>Sign in or create an account to review your family invitation.</p>}
      {login && state?.changed && <p className="auth-success" role="status"><Check size={18}/> Password updated. Sign in with your new password.</p>}
      <form onSubmit={submit} onChange={() => { if (failure) setFailure(''); if (error) clearError(); }}>
        {signup && <div className="auth-field">
          <label htmlFor="fullName">Full name</label>
          <div className="auth-input"><UserRound size={18} />
            <input id="fullName" name="fullName" onChange={e => {
              const stem = e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^[^a-z]+|[.]+$/g, '');
              suggest((stem.slice(0, 19) || 'home') + suffix);
            }} autoComplete="name"  placeholder="Your name" maxLength={80} required />
          </div>
        </div>}
        {signup && <div className="auth-field">
          <label htmlFor="handle">Apnaa username</label>
          <div className="auth-input">@<input id="handle" name="handle" required maxLength={24}
            pattern="[a-z][a-z0-9._]{2,23}" autoCapitalize="none" autoComplete="off"
            title="Start with a letter. Use 3 to 24 letters, digits, dots or underscores."
            value={username ?? suggestion} placeholder="your.name"
            onChange={e => edit(e.target.value.toLowerCase().replace(/^@/, ''))} /></div>
          <small>If taken, we’ll assign a unique username you can change in Settings.</small>
          <label className="mt-2"><input type="checkbox" name="discoverable" /> Allow invites by exact username</label>
        </div>}
        {!reset && <div className="auth-field">
          <label htmlFor="email">Email address</label>
          <div className="auth-input"><Mail size={18} />
            <input id="email" type="email" name="email" autoComplete={login ? 'username' : 'email'}
              inputMode="email" autoCapitalize="none" spellCheck={false} required placeholder="you@example.com" />
          </div>
        </div>}
        {(login || signup || reset) && <PasswordField existing={login} />}
        {(signup || reset) && <PasswordField confirm />}
        {login && <Link className="auth-forgot" to="/forgot-password" state={next} onClick={clearError}>Forgot password?</Link>}
        {(failure || error) && <p className="auth-error" role="alert">{failure || error}</p>}
        <button type="submit" className="auth-primary" disabled={!!pending}>
          {action} {pending === 'form' ? <LoaderCircle size={18} className="animate-spin"/> : <ArrowRight size={19}/>}
        </button>
      </form>
      {googleEnabled && client && (login || signup) && <>
        <div className="auth-divider">or</div>
        <button className="auth-google" disabled={!!pending} onClick={google}>
          {pending === 'google' ? <LoaderCircle size={18} className="animate-spin"/> : <span aria-hidden="true">G</span>}
          Continue with Google
        </button>
      </>}
    </>}
    {login || signup ? <p className="auth-footnote">
      {login ? 'New to Apnaa? ' : 'Already have an account? '}
      <Link to={login ? '/signup' : '/login'} state={next} onClick={clearError}>{login ? 'Create an account' : 'Sign in'}</Link>
    </p> : session.kind === 'recovery' ?
      <button className="auth-back" onClick={() => logout().catch(() => setFailure('Couldn’t end recovery. Please try again.'))}>
        <ArrowLeft size={16} /> Cancel and sign in
      </button> :
      <Link className="auth-back" to="/login" onClick={clearError} state={next}><ArrowLeft size={16}/> Back to sign in</Link>}
  </div>;
}

export function AuthPage({ page, destination }: { page: Page; destination: string }) {
  const { demoAvailable, enterDemo, session } = useAuth();
  const navigate = useNavigate();
  return <main className="auth-layout">
    <AuthScene key={page} preview={page === 'login' || page === 'signup'}
      room={page === 'login' ? 'home' : page === 'signup' ? 'together' : 'memories'} />
    <section className="auth-panel">
      <header className="auth-tools">
        <ThemeSwitch />
        {demoAvailable && <button type="button" className="auth-demo" onClick={() => {
          enterDemo();
          navigate(destination, { replace: true });
        }}><DoorOpen size={17}/> Explore demo</button>}
      </header>
      {session.kind === 'loading'
        ? <div className="auth-content text-center" role="status">Opening Apnaa…</div>
        : <AuthForm key={page} page={page} />}
      {demoAvailable && <small className="auth-preview">Preview mode · Account services aren’t connected</small>}
    </section>
  </main>;
}

