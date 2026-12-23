"use client";

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
  Phone,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { sendPhoneCode, verifyPhoneCode } from '@/lib/auth-phone';
import { normalizeLoginEmail } from '@/lib/login-profile';
import styles from './AuthScreen.module.css';
import VoidWordmark from './VoidWordmark';
import InteractiveGrid from './InteractiveGrid';

type AuthMode = 'login' | 'signup' | 'reset' | 'phone';
type SocialProvider = 'google' | 'github';
type ErrorField = 'email' | 'password' | 'both' | 'phone' | 'otp' | 'terms' | null;

const providers: { id: SocialProvider; label: string }[] = [
  { id: 'google', label: 'Google' },
  { id: 'github', label: 'GitHub' },
];

const SOCIAL_LINKS = {
  github: 'https://github.com/ASHIT2007',
  linkedin: 'https://www.linkedin.com/in/ashit-tiwary-933369277/',
} as const;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MODE_EASE = [0.22, 1, 0.36, 1] as const;

function classifyAuthError(message: string, mode: AuthMode): ErrorField {
  const lower = message.toLowerCase();
  if (mode === 'phone') {
    if (lower.includes('code') || lower.includes('otp') || lower.includes('token') || lower.includes('6-digit')) return 'otp';
    return 'phone';
  }
  if (mode === 'reset') return 'email';
  if (lower.includes('terms')) return 'terms';
  if (lower.includes('invalid login credentials') || lower.includes('invalid credentials')) return 'both';
  if (lower.includes('password')) return 'password';
  if (lower.includes('email') || lower.includes('user not found') || lower.includes('already exists') || lower.includes('already registered')) return 'email';
  return null;
}

function formatAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password.';
  }
  return message;
}

function VoidBrandLockup({ logoSize = 26, wordmarkWidth = 84 }: { logoSize?: number; wordmarkWidth?: number }) {
  return (
    <span className={styles.brandLockup}>
      <Image src="/void%20logo%20white.png" alt="" width={logoSize} height={logoSize} priority />
      <VoidWordmark tone="white" width={wordmarkWidth} decorative />
    </span>
  );
}

function ProviderIcon({ provider }: { provider: SocialProvider }) {
  if (provider === 'google') {
    return (
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23 12.245c0-.905-.075-1.565-.236-2.25h-10.54v4.083h6.186c-.124 1.014-.797 2.542-2.294 3.569l-.021.136 3.332 2.53.23.022C21.779 18.417 23 15.593 23 12.245z"
        />
        <path
          fill="#34A853"
          d="M12.225 23c3.03 0 5.574-.978 7.433-2.665l-3.542-2.688c-.948.648-2.22 1.1-3.891 1.1a6.745 6.745 0 01-6.386-4.572l-.132.011-3.465 2.628-.045.124C4.043 20.531 7.835 23 12.225 23z"
        />
        <path
          fill="#FBBC05"
          d="M5.84 14.175A6.65 6.65 0 015.463 12c0-.758.138-1.491.361-2.175l-.006-.147-3.508-2.67-.115.054A10.831 10.831 0 001 12c0 1.772.436 3.447 1.197 4.938l3.642-2.763z"
        />
        <path
          fill="#EA4335"
          d="M12.225 5.253c2.108 0 3.529.892 4.34 1.638l3.167-3.031C17.787 2.088 15.255 1 12.225 1 7.834 1 4.043 3.469 2.197 7.062l3.63 2.763a6.77 6.77 0 016.398-4.572z"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="#FFFFFF" aria-hidden="true">
      <path d="M12 .8a11.2 11.2 0 0 0-3.54 21.83c.56.1.76-.24.76-.54v-2.08c-3.12.68-3.78-1.32-3.78-1.32-.51-1.3-1.24-1.65-1.24-1.65-1.02-.7.08-.69.08-.69 1.13.08 1.72 1.15 1.72 1.15 1 1.72 2.63 1.22 3.27.94.1-.73.39-1.23.71-1.51-2.49-.28-5.11-1.25-5.11-5.54 0-1.22.44-2.22 1.15-3.01-.11-.28-.5-1.42.11-2.96 0 0 .94-.3 3.08 1.15a10.68 10.68 0 0 1 5.6 0c2.14-1.45 3.08-1.15 3.08-1.15.61 1.54.22 2.68.11 2.96.72.79 1.15 1.79 1.15 3.01 0 4.3-2.63 5.25-5.13 5.53.4.35.76 1.03.76 2.08v3.14c0 .3.2.65.77.54A11.2 11.2 0 0 0 12 .8Z" />
    </svg>
  );
}

function LinkedInIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">
      <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z" />
    </svg>
  );
}

function GitHubMonoIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">
      <path d="M12 .8a11.2 11.2 0 0 0-3.54 21.83c.56.1.76-.24.76-.54v-2.08c-3.12.68-3.78-1.32-3.78-1.32-.51-1.3-1.24-1.65-1.24-1.65-1.02-.7.08-.69.08-.69 1.13.08 1.72 1.15 1.72 1.15 1 1.72 2.63 1.22 3.27.94.1-.73.39-1.23.71-1.51-2.49-.28-5.11-1.25-5.11-5.54 0-1.22.44-2.22 1.15-3.01-.11-.28-.5-1.42.11-2.96 0 0 .94-.3 3.08 1.15a10.68 10.68 0 0 1 5.6 0c2.14-1.45 3.08-1.15 3.08-1.15.61 1.54.22 2.68.11 2.96.72.79 1.15 1.79 1.15 3.01 0 4.3-2.63 5.25-5.13 5.53.4.35.76 1.03.76 2.08v3.14c0 .3.2.65.77.54A11.2 11.2 0 0 0 12 .8Z" />
    </svg>
  );
}

export default function AuthScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [sentPhone, setSentPhone] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const [mode, setMode] = useState<AuthMode>('login');
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [pending, setPending] = useState<'email' | 'phone' | SocialProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorField, setErrorField] = useState<ErrorField>(null);
  const [errorPulse, setErrorPulse] = useState(0);
  const [success, setSuccess] = useState<string | null>(null);
  const submissionRef = useRef(false);
  const clearTimerRef = useRef<number | null>(null);
  const busy = pending !== null;
  const requiresTerms = mode === 'login' || mode === 'signup' || mode === 'phone';

  const triggerFieldError = (message: string, field: ErrorField) => {
    setError(message);
    setSuccess(null);
    setErrorField(field);
    setErrorPulse((n) => n + 1);
    if (clearTimerRef.current !== null) window.clearTimeout(clearTimerRef.current);
    clearTimerRef.current = window.setTimeout(() => {
      setErrorField(null);
      clearTimerRef.current = null;
    }, 2200);
  };

  useEffect(() => {
    return () => {
      if (clearTimerRef.current !== null) window.clearTimeout(clearTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    if (query.has('error') || hash.has('error')) {
      // OAuth callback errors are browser URL state unavailable during server rendering.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError('That sign-in could not be completed. Please try again.');
      for (const key of ['error', 'error_code', 'error_description']) {
        query.delete(key);
        hash.delete(key);
      }
      window.history.replaceState(null, '', `${window.location.pathname}${query.size ? `?${query}` : ''}${hash.size ? `#${hash}` : ''}`);
    }
  }, []);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timeout = setTimeout(() => setResendIn(value => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timeout);
  }, [resendIn]);

  const clearFieldError = () => {
    if (clearTimerRef.current !== null) {
      window.clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
    setError(null);
    setErrorField(null);
  };

  const ensureTermsAccepted = () => {
    if (!requiresTerms || acceptedTerms) return true;
    triggerFieldError('Please agree to the Terms & Conditions to continue.', 'terms');
    return false;
  };

  const changeMode = (next: AuthMode) => {
    if (busy) return;
    setMode(next);
    clearFieldError();
    setSuccess(null);
    setPassword('');
    setShowPassword(false);
  };

  const handleAuth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedEmail = normalizeLoginEmail(email);

    if (mode === 'phone') {
      if (!sentPhone && !phone.trim()) {
        triggerFieldError('Please enter your phone number.', 'phone');
        return;
      }
      if (sentPhone && !/^\d{6}$/.test(otp)) {
        triggerFieldError('Please enter the 6-digit SMS code.', 'otp');
        return;
      }
    } else {
      if (!normalizedEmail || !EMAIL_PATTERN.test(normalizedEmail)) {
        triggerFieldError('Please enter a valid email address.', 'email');
        return;
      }
      if (mode !== 'reset') {
        if (!password) {
          triggerFieldError('Please enter your password.', 'password');
          return;
        }
        if (mode === 'signup' && password.length < 6) {
          triggerFieldError('Password must be at least 6 characters.', 'password');
          return;
        }
      }
    }

    if (!ensureTermsAccepted()) return;
    if (submissionRef.current) return;
    submissionRef.current = true;
    setPending(mode === 'phone' ? 'phone' : 'email');
    clearFieldError();
    setSuccess(null);
    try {
      if (mode === 'phone') {
        if (sentPhone) {
          await verifyPhoneCode(sentPhone, otp);
        } else {
          if (resendIn > 0) throw new Error(`Please wait ${resendIn} seconds before requesting another code.`);
          setSentPhone(await sendPhoneCode(phone));
          setResendIn(60);
          setSuccess('Code sent. Check your SMS messages.');
        }
      } else if (mode === 'reset') {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
          redirectTo: `${window.location.origin}/update-password`,
        });
        if (authError) throw authError;
        setSuccess('If an account exists for this email, you’ll receive a password reset link.');
      } else if (mode === 'login') {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
        if (authError) throw authError;
      } else {
        const { data, error: authError } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: { emailRedirectTo: `${window.location.origin}/` },
        });
        if (authError) throw authError;
        if (data.user?.identities?.length === 0) {
          triggerFieldError('An account with this email already exists. Please log in instead.', 'email');
        } else if (!data.session) {
          setSuccess('Check your email to verify your account and get started.');
        }
      }
    } catch (authError) {
      const rawMessage = authError instanceof Error ? authError.message : 'Unable to connect. Please try again.';
      const field = classifyAuthError(rawMessage, mode);
      triggerFieldError(formatAuthError(rawMessage), field);
    } finally {
      submissionRef.current = false;
      setPending(null);
    }
  };

  const handleSocialAuth = async (provider: SocialProvider) => {
    if (!ensureTermsAccepted()) return;
    if (submissionRef.current) return;
    submissionRef.current = true;
    setPending(provider);
    clearFieldError();
    setSuccess(null);
    const label = providers.find((item) => item.id === provider)!.label;
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
        headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '' },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`${label} sign-in is unavailable right now.`);
      const settings = await response.json();
      if (settings.external?.[provider] !== true) {
        throw new Error(`${label} sign-in isn’t available yet.`);
      }
      const { data, error: authError } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/`, skipBrowserRedirect: true },
      });
      if (authError) throw authError;
      if (!data.url) throw new Error('Unable to start sign-in. Please try again.');
      window.location.assign(data.url);
    } catch (authError) {
      const message = authError instanceof Error && authError.name !== 'TypeError' && authError.name !== 'TimeoutError'
        ? authError.message
        : `${label} sign-in could not connect. Please try again.`;
      triggerFieldError(message, null);
      submissionRef.current = false;
      setPending(null);
    }
  };

  const isSignup = mode === 'signup';
  const showEditorialIntro = mode === 'login' || mode === 'signup';
  const showCompactTitle = mode === 'phone' || mode === 'reset';
  const compactHeadingText = mode === 'phone' ? 'Phone sign-in' : 'Reset password';

  const editorialHeading = isSignup ? 'Think beyond limits' : 'Your models, one space';
  const editorialSubtitle = isSignup
    ? 'One minimal workspace for every AI model'
    : 'Pick up right where you left off';

  const submitLabel =
    mode === 'phone'
      ? (sentPhone ? 'Verify & sign in' : 'Send SMS code')
      : mode === 'reset'
        ? 'Send reset link'
        : isSignup
          ? 'Create account'
          : 'Sign in';

  const emailHasError = errorField === 'email' || errorField === 'both';
  const passwordHasError = errorField === 'password' || errorField === 'both';
  const phoneHasError = errorField === 'phone';
  const otpHasError = errorField === 'otp';
  const termsHasError = errorField === 'terms';

  return (
    <main className={styles.page}>
      <InteractiveGrid />

      <header className={styles.brand} aria-label="VOID">
        <VoidBrandLockup logoSize={28} wordmarkWidth={88} />
      </header>

      <div className={styles.content}>
        <div className={styles.authStack}>
          <AnimatePresence mode="wait" initial={false}>
            {showEditorialIntro && (
              <motion.div
                key={`intro-${mode}`}
                className={styles.editorialIntro}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: MODE_EASE }}
              >
                <h1 id="auth-title" className={styles.editorialTitle}>{editorialHeading}</h1>
                <p className={styles.editorialSubtitle}>{editorialSubtitle}</p>
              </motion.div>
            )}
          </AnimatePresence>

          <motion.section
            layout="position"
            transition={{ duration: 0.34, ease: MODE_EASE }}
            className={styles.card}
            aria-label={mode === 'login' ? 'Sign in' : isSignup ? 'Create account' : compactHeadingText}
          >
            <AnimatePresence mode="wait" initial={false}>
              {showCompactTitle && (
                <motion.div
                  key={`compact-${mode}`}
                  className={styles.cardHeader}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: MODE_EASE }}
                >
                  <h1 id="auth-title" className={styles.title}>{compactHeadingText}</h1>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence initial={false}>
              {error && (
                <motion.p
                  key={`err-${errorPulse}`}
                  className={styles.errorText}
                  role="alert"
                  id="auth-error"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: MODE_EASE }}
                >
                  <AlertCircle size={15} strokeWidth={2} aria-hidden="true" className={styles.errorIcon} />
                  <span>{error}</span>
                </motion.p>
              )}
              {success && (
                <motion.p
                  key="success-note"
                  className={styles.successText}
                  role="status"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: MODE_EASE }}
                >
                  {success}
                </motion.p>
              )}
            </AnimatePresence>

            <motion.form
              key={mode}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: MODE_EASE }}
              onSubmit={handleAuth}
              className={styles.form}
              noValidate
              aria-busy={busy}
              aria-labelledby="auth-title"
              aria-describedby={error ? 'auth-error' : undefined}
            >
              {mode === 'phone' ? <>
                <div className={styles.field}>
                  <label htmlFor="auth-phone" className={styles.srOnly}>Phone number</label>
                  <div
                    key={phoneHasError ? `phone-err-${errorPulse}` : 'phone-ok'}
                    className={`${styles.inputWrap} ${phoneHasError ? styles.inputWrapError : ''}`}
                  >
                    <Phone size={16} aria-hidden="true" className={styles.fieldIcon} />
                    <input
                      id="auth-phone"
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      placeholder="+91 98765 43210"
                      value={phone}
                      disabled={busy || Boolean(sentPhone)}
                      aria-invalid={phoneHasError || undefined}
                      onChange={event => { setPhone(event.target.value); clearFieldError(); }}
                    />
                  </div>
                </div>
                {sentPhone && <div className={styles.field}>
                  <label htmlFor="auth-otp" className={styles.srOnly}>SMS code</label>
                  <div
                    key={otpHasError ? `otp-err-${errorPulse}` : 'otp-ok'}
                    className={`${styles.inputWrap} ${otpHasError ? styles.inputWrapError : ''}`}
                  >
                    <LockKeyhole size={16} aria-hidden="true" className={styles.fieldIcon} />
                    <input
                      id="auth-otp"
                      name="otp"
                      type="text"
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="6-digit code"
                      value={otp}
                      disabled={busy}
                      aria-invalid={otpHasError || undefined}
                      onChange={event => { setOtp(event.target.value.replace(/\D/g, '')); clearFieldError(); }}
                    />
                  </div>
                  <div className={styles.inlineRow}>
                    <button
                      type="button"
                      className={styles.inlineAction}
                      disabled={busy}
                      onClick={() => { setSentPhone(null); setOtp(''); setSuccess(null); clearFieldError(); }}
                    >
                      Change number
                    </button>
                    <button
                      type="button"
                      className={styles.inlineAction}
                      disabled={busy || resendIn > 0}
                      onClick={() => { setSentPhone(null); setOtp(''); setSuccess('Press Send SMS code to resend.'); }}
                    >
                      {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
                    </button>
                  </div>
                </div>}
              </> : (
                <div className={styles.field}>
                  <label htmlFor="auth-email" className={styles.srOnly}>Email</label>
                  <div
                    key={emailHasError ? `email-err-${errorPulse}` : 'email-ok'}
                    className={`${styles.inputWrap} ${emailHasError ? styles.inputWrapError : ''}`}
                  >
                    <Mail size={16} aria-hidden="true" className={styles.fieldIcon} />
                    <input
                      id="auth-email"
                      name="email"
                      type="email"
                      autoComplete="username"
                      inputMode="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="Email"
                      value={email}
                      aria-invalid={emailHasError || undefined}
                      onChange={(event) => { setEmail(event.target.value); clearFieldError(); setSuccess(null); }}
                      disabled={busy}
                    />
                  </div>
                </div>
              )}

              {mode !== 'reset' && mode !== 'phone' && (
                <div className={styles.field}>
                  <label htmlFor="auth-password" className={styles.srOnly}>Password</label>
                  <div
                    key={passwordHasError ? `pw-err-${errorPulse}` : 'pw-ok'}
                    className={`${styles.inputWrap} ${passwordHasError ? styles.inputWrapError : ''}`}
                  >
                    <LockKeyhole size={16} aria-hidden="true" className={styles.fieldIcon} />
                    <input
                      id="auth-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={isSignup ? 'new-password' : 'current-password'}
                      placeholder={isSignup ? 'Create password (min. 6 chars)' : 'Enter your password'}
                      value={password}
                      aria-invalid={passwordHasError || undefined}
                      onChange={(event) => { setPassword(event.target.value); clearFieldError(); }}
                      disabled={busy}
                      className={styles.passwordInput}
                    />
                    <button
                      type="button"
                      className={styles.passwordToggle}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      disabled={busy}
                      onClick={() => setShowPassword((current) => !current)}
                    >
                      {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                    </button>
                  </div>
                  {mode === 'login' && (
                    <div className={styles.forgotRow}>
                      <button
                        type="button"
                        className={styles.forgotLink}
                        disabled={busy}
                        onClick={() => changeMode('reset')}
                      >
                        Forgot password?
                      </button>
                    </div>
                  )}
                </div>
              )}

              {requiresTerms && (
                <div
                  key={termsHasError ? `terms-err-${errorPulse}` : 'terms-ok'}
                  className={`${styles.termsRow} ${termsHasError ? styles.termsRowError : ''}`}
                >
                  <label className={styles.termsLabel}>
                    <input
                      type="checkbox"
                      checked={acceptedTerms}
                      disabled={busy}
                      onChange={(event) => {
                        setAcceptedTerms(event.target.checked);
                        if (event.target.checked && errorField === 'terms') {
                          clearFieldError();
                        }
                      }}
                      className={styles.termsInput}
                    />
                    <span className={styles.checkboxBox} aria-hidden="true">
                      {acceptedTerms && <Check size={12} strokeWidth={3} />}
                    </span>
                    <span className={styles.termsText}>
                      I agree to the{' '}
                      <Link
                        href="/terms"
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.termsLink}
                        onClick={(event) => event.stopPropagation()}
                      >
                        Terms &amp; Conditions
                      </Link>
                    </span>
                  </label>
                </div>
              )}

              <button type="submit" className={styles.primaryButton} disabled={busy}>
                <span className={styles.primaryContent}>
                  {pending === 'email' || pending === 'phone' ? (
                    <>
                      <LoaderCircle size={16} className={styles.spinner} aria-hidden="true" />
                      <span>{mode === 'reset' ? 'Sending…' : 'Please wait…'}</span>
                    </>
                  ) : (
                    <>
                      <span>{submitLabel}</span>
                      <ArrowRight size={16} className={styles.primaryArrow} aria-hidden="true" />
                    </>
                  )}
                </span>
              </button>
            </motion.form>

            {mode !== 'reset' && mode !== 'phone' && (
              <>
                <div className={styles.divider}><span>OR</span></div>
                <div className={styles.providers} role="group" aria-label="Other sign-in options">
                  {providers.map(({ id, label }) => (
                    <button
                      key={id}
                      type="button"
                      className={styles.providerButton}
                      aria-label={`Continue with ${label}`}
                      disabled={busy}
                      onClick={() => void handleSocialAuth(id)}
                    >
                      {pending === id ? <LoaderCircle size={16} className={styles.spinner} aria-hidden="true" /> : <ProviderIcon provider={id} />}
                      <span>{label}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className={styles.providerButton}
                    aria-label="Continue with phone"
                    disabled={busy}
                    onClick={() => changeMode('phone')}
                  >
                    <Phone size={15} aria-hidden="true" />
                    <span>Phone</span>
                  </button>
                </div>
              </>
            )}

            <div className={styles.footer}>
              <span className={styles.modePrompt}>
                {mode === 'phone'
                  ? 'Prefer email?'
                  : mode === 'reset'
                    ? 'Remembered it?'
                    : mode === 'login'
                      ? 'New to VOID?'
                      : 'Have an account?'}
              </span>
              <button
                key={`switch-${mode}`}
                type="button"
                disabled={busy}
                className={styles.switchPill}
                onClick={(event) => {
                  event.currentTarget.blur();
                  changeMode(mode === 'login' ? 'signup' : 'login');
                }}
              >
                {mode === 'phone' ? 'Sign in' : mode === 'login' ? 'Sign up' : 'Log in'}
              </button>
            </div>
          </motion.section>

          <div className={styles.socialRow} aria-label="Follow us on social media">
            <span className={styles.followLabel}>Follow us on</span>
            <div className={styles.socialLinks}>
              <a
                href={SOCIAL_LINKS.github}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.socialIconLink}
                aria-label="Follow on GitHub"
                title="GitHub"
              >
                <GitHubMonoIcon />
              </a>
              <a
                href={SOCIAL_LINKS.linkedin}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.socialIconLink}
                aria-label="Follow on LinkedIn"
                title="LinkedIn"
              >
                <LinkedInIcon />
              </a>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
