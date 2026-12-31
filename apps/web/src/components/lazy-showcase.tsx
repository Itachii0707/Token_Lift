'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';

// The showcase pulls in the full result workspace + browser extractor
// generators (~120 KB). It sits well below the fold, so defer even downloading
// that chunk until the section approaches the viewport — initial homepage
// hydration (and Lighthouse TBT) stays lean, and the 800px root margin means
// it is ready before the user scrolls to it.
const ShowcaseSwitcher = dynamic(
  () => import('@/components/showcase-switcher').then((m) => m.ShowcaseSwitcher),
  {
    ssr: false,
    loading: () => (
      <div aria-busy="true" className="space-y-6">
        <p className="font-mono text-xs text-muted-foreground">Loading interactive examples…</p>
        <div className="h-96 border border-border bg-muted/35" />
      </div>
    ),
  }
);

export function LazyShowcase() {
  const ref = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setShow(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShow(true);
          observer.disconnect();
        }
      },
      { rootMargin: '800px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="min-h-[720px]">
      {show ? (
        <ShowcaseSwitcher />
      ) : (
        <div aria-busy="true" className="space-y-6">
          <p className="font-mono text-xs text-muted-foreground">Loading interactive examples…</p>
          <div className="h-[720px] border border-border bg-muted/35" />
        </div>
      )}
    </div>
  );
}
