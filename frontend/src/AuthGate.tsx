import { ThemeSwitch } from './components/ThemeSwitch';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { bindAccount, jsonRequest } from './cloudFetch';
import { Welcome } from './components/Welcome';
import { NashMark } from './components/NashMark';
import garden from './assets/nash-thought-garden.webp';

type Challenge = { challenge: 'SOFTWARE_TOKEN_MFA' | 'NEW_PASSWORD_REQUIRED' | 'MFA_SETUP'; session: string };
type AuthReply = { authenticated: true } | Challenge;
type Pending = { destination: string; expires_in: number; resend_in: number; resend_for: number };
type Options = { enabled: boolean; pending?: Pending };
type Identity = { id: string; can_invite?: boolean; welcome?: boolean };
const accountEvent = 'nash-account-event';

async function identity(): Promise<Identity | null> {
  let res = await fetch('/api/auth/me');
  if (res.status === 401) {
    const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
    if (refreshed.ok) res = await fetch('/api/auth/me');
  }
  if (res.status === 401) return null;
  if (!res.ok) throw new Error('No se pudo abrir Nash.');
  const data: Identity = await res.json();
  if (!data.id) throw new Error('No se pudo abrir la cuenta.');
  return data;
}

const googleErrors: Record<string, string> = {
  '#google-error': 'No se pudo verificar tu cuenta. Usa el correo de tu cuenta de Nash o entra con tu contraseña.',
  '#google-wait': 'Espera antes de pedir otro código o entra con tu contraseña.',
};

function GoogleIcon() {
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.09-1.92 3.27-4.75 3.27-8.09Z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z" />
    <path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84Z" />
    <path fill="#EA4335" d="M12 5.36c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.55 10.55 0 0 0 12 1a11 11 0 0 0-9.82 6.05l3.66 2.84C6.71 7.29 9.14 5.36 12 5.36Z" />
  </svg>;
}

function LoginMark() {
  return <header className="login-brand">
    <img src={garden} alt="" width="1080" height="1037" draggable="false" />
    <NashMark />
  </header>;
}

function useEmailCode() {
  const [pending, setPending] = useState<(Pending & { received: number })>();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!pending) return;
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [pending]);
  const elapsed = pending ? Math.max(0, Math.floor((now - pending.received) / 1000)) : 0;
  return {
    pending,
    showCode: useCallback((data?: Pending) => setPending(data && { ...data, received: Date.now() }), []),
    expired: Boolean(pending && elapsed >= pending.expires_in),
    canResend: Boolean(pending && elapsed < pending.resend_for),
    wait: pending ? pending.resend_in - elapsed : 0,
  };
}

export function AuthGate({ children }: { children: (owner: string, logout: () => Promise<void>, canInvite: boolean, firstVisit: boolean) => ReactNode }) {
  const [account, setAccount] = useState<Identity | null>(null);
  const [firstVisit, setFirstVisit] = useState(false);
  const invitation = window.location.hash === '#invitacion';
  const [loading, setLoading] = useState(true);
  const [google, setGoogle] = useState(false);
  const { pending, showCode, expired, canResend, wait } = useEmailCode();
  const [resends, setResends] = useState(0);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<Challenge>();
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const codeField = useRef<HTMLInputElement>(null);

  const reset = useCallback(() => {
    setPassword(''); setShowPassword(false); setChallenge(undefined); showCode();
    setSecret(''); setCode(''); setError(''); setResends(0);
  }, [showCode]);

  useEffect(() => {
    let active = true;
    async function open() {
      const id = await identity();
      if (!active) return;
      if (id) { bindAccount(id.id); setAccount(id); return; }
      const options = await jsonRequest<Options>('/api/auth/google/options').catch(() => ({ enabled: false, pending: undefined }));
      if (!active) return;
      setGoogle(options.enabled);
      const hash = window.location.hash;
      if (hash.startsWith('#google-')) history.replaceState(null, '', window.location.pathname + window.location.search);
      if (hash === '#google-code' && !options.pending) setError('La verificación venció. Vuelve a entrar con Google.');
      else if (googleErrors[hash]) setError(googleErrors[hash]);
      else if (!hash || hash === '#google-code') showCode(options.pending);
    }
    void open().catch(() => { if (active) setError('No se pudo conectar con Nash.'); })
      .finally(() => { if (active) setLoading(false); });
    const signedOut = () => {
      active = false;
      setLoading(false);
      window.dispatchEvent(new Event('nash-stop-voice'));
      bindAccount(null);
      reset(); setEmail(''); setAccount(null); setFirstVisit(false);
      void jsonRequest<Options>('/api/auth/google/options').then(value => setGoogle(value.enabled)).catch(() => setGoogle(false));
    };
    const otherTab = (event: StorageEvent) => {
      if (event.key === accountEvent) signedOut();
    };
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('nash-signed-out', signedOut);
    window.addEventListener('storage', otherTab);
    window.addEventListener('pageshow', restored);
    return () => {
      active = false;
      window.removeEventListener('nash-signed-out', signedOut);
      window.removeEventListener('storage', otherTab);
      window.removeEventListener('pageshow', restored);
    };
  }, [reset, showCode]);
  useEffect(() => { codeField.current?.focus(); }, [pending, challenge, loading]);

  async function logout() {
    window.dispatchEvent(new Event('nash-stop-voice'));
    await jsonRequest('/api/auth/logout', {});
    window.dispatchEvent(new Event('nash-signed-out'));
    localStorage.setItem(accountEvent, crypto.randomUUID());
  }

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError('');
    try { await action(); }
    catch (err) {
      setError(err instanceof Error && !(err instanceof TypeError || err instanceof SyntaxError)
        ? err.message : 'No se pudo conectar con Nash. Inténtalo de nuevo.');
      codeField.current?.select();
    }
    finally { setBusy(false); }
  }

  function startGoogle() {
    void run(async () => {
      const { url } = await jsonRequest<{ url: string }>('/api/auth/google/start', {});
      setPassword('');
      window.location.assign(url);
    });
  }

  function resend() {
    void run(async () => {
      const next = await jsonRequest<Pending>('/api/auth/google/resend', {});
      showCode(next); setResends(value => value + 1); setCode('');
    });
  }

  function back() {
    void run(async () => {
      if (pending) await jsonRequest('/api/auth/google/cancel', {});
      reset();
    });
  }

  const isNewPassword = challenge?.challenge === 'NEW_PASSWORD_REQUIRED';
  const verifying = Boolean(pending || challenge);
  const ready = verifying ? (isNewPassword ? code.length >= 12 : !expired && code.length === 6) : email.trim() && password;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    if (isNewPassword && (!/[a-z]/.test(code) || !/[A-Z]/.test(code) || !/[0-9]/.test(code) || !/[^a-zA-Z0-9\s]/.test(code))) {
      setError('Incluye al menos una mayúscula, una minúscula, un número y un símbolo.');
      return;
    }
    void run(async () => {
      const answer = pending
        ? await jsonRequest<AuthReply>('/api/auth/google/verify', { code })
        : challenge
          ? await jsonRequest<AuthReply>('/api/auth/challenge', { ...challenge, email: email.trim(), code })
          : await jsonRequest<AuthReply>('/api/auth/login', { email: email.trim(), password });
      setPassword(''); setShowPassword(false); setCode(''); setSecret('');
      if ('authenticated' in answer) {
        const id = await identity();
        if (!id) throw new Error('No se pudo abrir la sesión. Vuelve a entrar.');
        localStorage.setItem(accountEvent, crypto.randomUUID());
        if (invitation) history.replaceState(null, '', window.location.pathname + window.location.search);
        reset(); setEmail(''); bindAccount(id.id); setAccount(id);
      } else {
        if (answer.challenge === 'MFA_SETUP') {
          const setup = await jsonRequest<{ secret: string; session: string }>('/api/auth/mfa/setup', { session: answer.session });
          setSecret(setup.secret); answer.session = setup.session;
        }
        setChallenge(answer);
      }
    });
  }

  if (account && invitation) return <main className="cloud-login">
    <section className="login-panel">
      <LoginMark />
      <div className="login-form">
        <h1>Ya hay una sesión abierta</h1>
        <p>Para usar tu invitación, cierra primero la sesión de este navegador.</p>
        <button type="button" disabled={busy} onClick={() => void run(logout)}>Cerrar sesión</button>
        {error && <p role="alert">{error}</p>}
        <a href="/">Volver a Nash</a>
      </div>
    </section>
  </main>;
  if (account?.welcome) return <main className="cloud-login welcome-page">
    <ThemeSwitch />
    <section className="login-panel">
      <LoginMark />
      <Welcome key={account.id} logout={logout} onReady={() => {
        setAccount(prev => prev?.id === account.id ? { ...prev, welcome: false } : prev);
        setFirstVisit(true);
      }} />
    </section>
  </main>;
  if (account) return <div key={account.id}>{children(account.id, logout, Boolean(account.can_invite), firstVisit)}</div>;
  if (loading) return <main className="cloud-login opening">
    <div className="opening-garden" role="status">
      <span className="sr-only">Cargando Nash</span>
      <div aria-hidden="true">
        <LoginMark />
        <div className="opening-seeds"><i /><i /><i /></div>
      </div>
    </div>
  </main>;
  const title = pending ? 'Revisa tu correo' : isNewPassword ? 'Nueva contraseña'
    : secret ? 'Configura tu acceso' : challenge ? 'Verifica tu acceso' : invitation ? 'Tu invitación' : 'Inicia sesión';
  return <main className="cloud-login">
    <ThemeSwitch />
    <section className="login-panel">
      <LoginMark />
      <form className="login-form" onSubmit={submit} aria-busy={busy}>
        <h1>{title}</h1>
        {!verifying ? <>
          {invitation && <p>Entra con el correo y la contraseña temporal de tu invitación. Después elige una contraseña y configura tu aplicación de autenticación.</p>}
          {google && !invitation && <>
            <button type="button" className="login-google" disabled={busy} onClick={startGoogle}><GoogleIcon />Continuar con Google</button>
            <div className="login-divider">o</div>
          </>}
          {!invitation && <p>Si recibiste una invitación, usa tu correo y la contraseña temporal.</p>}
          <label>Correo<input name="email" type="email" autoComplete="username" autoCapitalize="none" required value={email} onChange={e => setEmail(e.target.value)} /></label>
          <div className="login-password"><label htmlFor="login-password">Contraseña</label><span>
            <input id="login-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
            <button type="button" aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} onClick={() => setShowPassword(!showPassword)}>
              <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />
                {showPassword && <path d="M3 3l18 18" />}
              </svg>
            </button>
          </span></div>
        </> : <>
          {pending ? <p role="status">{resends ? 'Enviamos un nuevo código a ' : 'Enviamos un código a '}<strong>{pending.destination}</strong>.{!expired && ' Vence en 5 minutos.'}</p>
            : isNewPassword ? <p>Usa al menos 12 caracteres con mayúsculas, minúsculas, un número y un símbolo.</p>
            : secret ? <><p>Añade esta clave a tu aplicación de autenticación y escribe el código que genere.</p><code className="mfa-secret">{secret}</code></>
            : <p>Escribe el código de tu aplicación de autenticación.</p>}
          <label>{isNewPassword ? 'Nueva contraseña' : 'Código de 6 dígitos'}
            <input key={title} ref={codeField} className={isNewPassword ? '' : 'login-code'} name={isNewPassword ? 'new-password' : 'code'}
              autoComplete={isNewPassword ? 'new-password' : 'one-time-code'} type={isNewPassword ? 'password' : 'text'}
              disabled={expired} inputMode={isNewPassword ? undefined : 'numeric'} required minLength={isNewPassword ? 12 : 6}
              pattern={isNewPassword ? undefined : '[0-9]{6}'} value={code}
              onChange={e => {
                setError('');
                setCode(isNewPassword ? e.target.value : e.target.value.replace(/\D/g, '').slice(0, 6));
              }} />
          </label>
        </>}
        {expired && <p role="status">{canResend ? 'El código venció. Pide otro para continuar.' : 'El código venció. Vuelve a entrar con Google.'}</p>}
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={busy || !ready}>
          {busy ? 'Conectando…' : isNewPassword ? 'Continuar' : verifying ? 'Verificar código' : 'Entrar'}
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 12h17m-7-7 7 7-7 7" /></svg>
        </button>
        {!verifying && invitation && <a className="login-link" href="/">Volver al inicio de sesión</a>}
        {canResend && <button type="button" className="login-link" disabled={busy || wait > 0} onClick={resend}>
          {wait > 0 ? `Reenviar código en ${wait} s` : 'Reenviar código'}
        </button>}
        {verifying && <button type="button" className="login-link" disabled={busy} onClick={back}>Volver</button>}
        {!verifying && <nav className="login-info" aria-label="Información de Nash">
          <a href="/assets/privacidad-v2.html">Privacidad</a>
          <a href="/assets/condiciones-v2.html">Condiciones</a>
        </nav>}
      </form>
    </section>
  </main>;
}
