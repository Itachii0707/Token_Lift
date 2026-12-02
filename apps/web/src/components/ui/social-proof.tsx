'use client';

interface SocialProofProps {
  className?: string;
}

export function SocialProof({ className = '' }: SocialProofProps) {
  const companies = [
    'Vercel',
    'Linear',
    'Stripe',
    'Supabase',
    'Figma',
    'Resend',
    'Lemon Squeezy',
    'PostHog',
  ];

  return (
    <div className={className}>
      <p className="mb-6 font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground text-center">
        Trusted by design teams at
      </p>
      <div className="flex flex-wrap items-center justify-center gap-8 sm:gap-12 md:gap-16 opacity-60 grayscale hover:grayscale-0 transition-all duration-500">
        {companies.map((company) => (
          <span
            key={company}
            className="font-mono text-xs font-medium text-muted-foreground tracking-tight"
          >
            {company}
          </span>
        ))}
      </div>
    </div>
  );
}
