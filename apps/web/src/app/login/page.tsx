'use client';

import { ArrowRight, Loader2, Lock } from 'lucide-react';
import Link from 'next/link';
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

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get('next'));
  const openAccess = !isSupabaseConfigured();

  const emailId = useId();
  const passwordId = useId();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (openAccess) {
      router.push(nextPath);
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError('Authentication client is unavailable. Check Supabase configuration.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: redirectTo },
        });
        if (signUpError) {
          setError(signUpError.message);
          return;
        }
        if (data.session) {
          router.push(nextPath);
          router.refresh();
          return;
        }
        setNotice('Check your inbox for a confirmation link to activate your account.');
        return;
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        setError(signInError.message);
        return;
      }
      router.push(nextPath);
      router.refresh();
    } catch {
      setError('Authentication failed. Please check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="w-full max-w-md p-6 sm:p-8 space-y-6">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-muted/50 px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
          <Lock className="size-3 text-accent" aria-hidden="true" />
          <span>{openAccess ? 'Local Workspace Mode' : 'Supabase Auth'}</span>
        </div>
        <h1 className="font-display text-3xl text-foreground">
          {mode === 'signin' ? 'Sign in to Tokenlift' : 'Create your workspace'}
        </h1>
        <p className="text-sm text-muted-foreground">
          {openAccess
            ? 'Supabase auth is not active in this environment — workspace access is open.'
            : 'Access your private extraction history, schedules, webhooks, and public share links.'}
        </p>
      </div>

      {openAccess ? (
        <Link
          href={nextPath}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-sm bg-accent px-4 font-mono text-sm font-medium text-accent-foreground hover:opacity-92 shadow-sm transition-opacity"
        >
          Continue to Workspace
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-1 rounded-sm border border-border bg-muted/50 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setNotice(null);
              }}
              className={`h-8 rounded-sm font-mono text-xs transition-colors cursor-pointer ${
                mode === 'signin'
                  ? 'bg-card text-foreground font-medium shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
                setNotice(null);
              }}
              className={`h-8 rounded-sm font-mono text-xs transition-colors cursor-pointer ${
                mode === 'signup'
                  ? 'bg-card text-foreground font-medium shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor={emailId} className="font-mono text-xs text-muted-foreground">
                Email
              </label>
              <Input
                id={emailId}
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@studio.dev"
                className="font-mono text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor={passwordId} className="font-mono text-xs text-muted-foreground">
                Password
              </label>
              <Input
                id={passwordId}
                type="password"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="font-mono text-sm"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-sm border border-destructive/30 bg-destructive/10 px-3 py-2 font-mono text-xs text-destructive"
              >
                {error}
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="rounded-sm border border-border bg-muted/60 px-3 py-2 font-mono text-xs text-foreground"
              >
                {notice}
              </div>
            )}

            <Button type="submit" disabled={busy} className="w-full">
              {busy ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>{mode === 'signin' ? 'Signing in…' : 'Creating account…'}</span>
                </>
              ) : (
                <>
                  <span>{mode === 'signin' ? 'Sign in' : 'Create account'}</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </>
              )}
            </Button>
          </form>
        </>
      )}
    </Card>
  );
}

export default function LoginPage() {
  const openAccess = !isSupabaseConfigured();
  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <SiteHeader isAuthenticated={false} openAccess={openAccess} />
      <main id="main-content" className="flex-1 flex items-center justify-center px-4 py-16">
        <Suspense
          fallback={
            <div className="w-full max-w-md h-80 rounded-sm border border-border bg-card animate-pulse" />
          }
        >
          <LoginForm />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}
