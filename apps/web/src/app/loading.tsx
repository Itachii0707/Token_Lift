export default function RootLoading() {
  return (
    <main
      id="main-content"
      aria-busy="true"
      className="mx-auto w-full max-w-6xl space-y-6 px-5 py-10"
    >
      <div className="h-9 w-64 animate-pulse bg-muted" />
      <div className="h-40 animate-pulse bg-muted/60" />
      <div className="h-64 animate-pulse bg-muted/40" />
      <span className="sr-only" role="status">
        Loading…
      </span>
    </main>
  );
}
