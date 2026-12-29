import type { Metadata } from 'next';

// page.tsx is a client component and cannot export metadata; this server
// layout keeps /login out of search results instead of inheriting the
// homepage title. Crawl must stay allowed (see robots.ts) so the
// noindex directive is actually seen.
export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in to your Tokenlift workspace.',
  robots: { index: false, follow: false },
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
