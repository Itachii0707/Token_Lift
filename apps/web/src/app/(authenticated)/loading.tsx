export default function AuthenticatedLoading() {
  return (
    <div className="space-y-8 animate-pulse" aria-busy="true" aria-label="Loading workspace">
      <div className="rounded-sm border border-border bg-card p-6 sm:p-8 space-y-5">
        <div className="h-9 w-72 max-w-full rounded-sm bg-muted" />
        <div className="h-11 w-full rounded-sm bg-muted" />
        <div className="flex gap-4">
          <div className="h-4 w-32 rounded-sm bg-muted" />
          <div className="h-4 w-32 rounded-sm bg-muted" />
        </div>
      </div>
      <div className="space-y-3">
        <div className="h-7 w-48 rounded-sm bg-muted" />
        <div className="divide-y divide-border rounded-sm border border-border bg-card">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex items-center justify-between p-4">
              <div className="space-y-2">
                <div className="h-5 w-44 rounded-sm bg-muted" />
                <div className="h-3.5 w-64 rounded-sm bg-muted" />
              </div>
              <div className="h-8 w-20 rounded-sm bg-muted" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
