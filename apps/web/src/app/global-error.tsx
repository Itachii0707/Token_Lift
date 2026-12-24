'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-dvh flex items-center justify-center bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100 p-6 font-sans">
        <main className="w-full max-w-md rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 space-y-4">
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight">Something went wrong</h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              An unexpected error prevented the application from loading.
            </p>
          </div>
          {error.digest ? (
            <p className="font-mono text-xs text-zinc-500">Ref: {error.digest}</p>
          ) : null}
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-9 items-center justify-center rounded-sm bg-zinc-900 px-4 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
