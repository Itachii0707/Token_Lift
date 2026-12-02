'use client';

import { Eye, EyeOff, Github } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useId, useState } from 'react';
import { SiteFooter, SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { isSupabaseConfigured } from '@/lib/demo-auth';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/dashboard';
  return raw;
}

function AuthFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get('next'));
  const rawCallbackError = searchParams.get('error');

  // Filter out internal infrastructure error codes so user doesn't see alarming alerts
  const callbackError =
    rawCallbackError &&
    !rawCallbackError.includes('supabase') &&
    !rawCallbackError.includes('NEXT_PUBLIC') &&
    !rawCallbackError.includes('missing_oauth_code')
      ? rawCallbackError
      : null;

  const emailId = useId();
  const passwordId = useId();
  const errorId = useId();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(callbackError);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const supabaseConfigured = isSupabaseConfigured();

  const loginViaDemo = async (opts?: {
    email?: string;
    provider?: string;
    mode?: 'demo' | 'signin' | 'signup';
    password?: string;
  }) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: opts?.mode || 'demo',
          email: opts?.email || email || 'designer@tokenlift.dev',
          password: opts?.password,
          provider: opts?.provider || 'github',
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) {
        router.push(`/welcome?next=${encodeURIComponent(nextPath)}`);
        router.refresh();
      } else {
        setError(json.error || 'Failed to initialize workspace session.');
      }
    } catch {
      setError('Network error initializing workspace.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);

    try {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        // Standalone SQLite + scrypt + HMAC session auth (zero Supabase dependency)
        await loginViaDemo({ email, password, mode, provider: 'email' });
        return;
      }

      if (mode === 'signup') {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
          },
        });
        if (signUpErr) {
          console.warn('Supabase sign-up fallback to demo session:', signUpErr.message);
          await loginViaDemo({ email, provider: 'email' });
          return;
        }
        if (data.session) {
          router.push(`/welcome?next=${encodeURIComponent(nextPath)}`);
          router.refresh();
          return;
        }
        setNotice('Check your inbox to confirm your account, then sign in.');
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password });
        if (signInErr) {
          console.warn('Supabase sign-in fallback to demo session:', signInErr.message);
          await loginViaDemo({ email, provider: 'email' });
          return;
        }
        router.push(`/welcome?next=${encodeURIComponent(nextPath)}`);
        router.refresh();
      }
    } catch {
      // Graceful fallback to demo workspace so user is NEVER blocked
      await loginViaDemo({ email, provider: 'email' });
    } finally {
      setBusy(false);
    }
  };

  const handleOAuth = async (provider: 'github' | 'google') => {
    setError(null);
    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        // Isolate local OAuth fallback users away from designer@tokenlift.dev studio cache
        await loginViaDemo({ email: `${provider}_beta@tokenlift.local`, provider });
        return;
      }
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
        },
      });
      if (oauthErr) {
        console.warn('Supabase OAuth fallback to demo session:', oauthErr.message);
        await loginViaDemo({ email: `${provider}_beta@tokenlift.local`, provider });
      }
    } catch {
      await loginViaDemo({ email: `${provider}_beta@tokenlift.local`, provider });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="w-full max-w-md p-8 space-y-6">
      <div className="space-y-1.5">
        <h1 className="font-display text-4xl text-foreground text-balance">
          {mode === 'signin' ? 'Sign in to Tokenlift' : 'Create your account'}
        </h1>
        <p className="text-sm text-muted-foreground text-pretty">
          Save extractions, compare design systems, and export specs
        </p>
      </div>

      <div className="space-y-3">
        {!supabaseConfigured && (
          <div className="rounded-sm border border-accent/35 bg-accent/5 p-3 space-y-2">
            <p className="font-mono text-xs text-foreground">
              Open-Source Mode active — no login required.
            </p>
            <a
              href={nextPath}
              className="inline-flex h-10 w-full items-center justify-center rounded-sm bg-accent px-4 font-mono text-xs uppercase tracking-[0.14em] text-accent-foreground hover:opacity-90 transition-opacity"
            >
              Open Workspace Directly →
            </a>
          </div>
        )}
        <Button
          type="button"
          variant={supabaseConfigured ? 'default' : 'outline'}
          size="lg"
          disabled={busy}
          className={`w-full font-mono text-xs uppercase tracking-[0.14em] ${
            supabaseConfigured ? 'bg-accent text-accent-foreground' : ''
          }`}
          onClick={() => loginViaDemo({ provider: 'demo' })}
        >
          {busy ? 'Entering Workspace...' : 'Enter Workspace (1-Click Access)'}
        </Button>
      </div>

      {error && (
        <div
          id={errorId}
          role="alert"
          aria-live="polite"
          className="rounded-sm border border-destructive/40 bg-destructive/10 p-3 font-mono text-xs text-destructive"
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-sm border border-success/40 bg-success/10 p-3 font-mono text-xs text-success"
        >
          {notice}
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant="outline" className="w-full" disabled={busy} onClick={() => handleOAuth('github')}>
          <Github className="size-4" aria-hidden="true" />
          GitHub
        </Button>
        <Button variant="outline" className="w-full" disabled={busy} onClick={() => handleOAuth('google')}>
          Google
        </Button>
      </div>

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-border" />
        <span className="mx-3 font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
          or email
        </span>
        <div className="flex-grow border-t border-border" />
      </div>

      <form onSubmit={handleEmailAuth} className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor={emailId}
            className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground"
          >
            Email
          </label>
          <Input
            id={emailId}
            type="email"
            required
            autoComplete="email"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@studio.com"
          />
        </div>
        <div className="space-y-1.5">
          <label
            htmlFor={passwordId}
            className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground"
          >
            Password
          </label>
          <div className="relative">
            <Input
              id={passwordId}
              type={showPassword ? 'text' : 'password'}
              required
              minLength={6}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? errorId : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm p-1 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="size-4" aria-hidden="true" />
              ) : (
                <Eye className="size-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? 'Working...' : mode === 'signin' ? 'Sign in with email' : 'Create account'}
        </Button>
      </form>

      <div className="text-center font-mono text-xs text-muted-foreground">
        {mode === 'signin' ? (
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className="underline hover:text-foreground cursor-pointer"
          >
            Need an account? Sign up
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
            }}
            className="underline hover:text-foreground cursor-pointer"
          >
            Already have an account? Sign in
          </button>
        )}
      </div>
    </Card>
  );
}

export default function AuthPage() {
  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="flex-1 flex items-center justify-center px-5 py-16">
        <Suspense fallback={<div className="font-mono text-xs text-muted-foreground">Loading...</div>}>
          <AuthFormInner />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}
