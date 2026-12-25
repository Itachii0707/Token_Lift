import { ScrollReveal } from '@/components/ui/scroll-reveal';

const FAQS = [
  {
    question: 'Is TokenLift free to use?',
    answer:
      'Yes. TokenLift is MIT-licensed open source. Run it locally at no cost, or self-host it with Docker on your own server. Hosted deploys on Vercel are optional.',
  },
  {
    question: 'Do I need API keys to extract a website?',
    answer:
      'No. Extraction and synthesis are deterministic by default with zero API keys. You can optionally add a Gemini or OpenAI key for richer synthesis, or explicitly opt in to the free Pollinations endpoint with FREE_LLM_ENABLED=true.',
  },
  {
    question: 'Where does my extracted data live?',
    answer:
      'By default everything stays on your own machine or server in a local SQLite database — tokens, screenshots, history, schedules and webhooks. Nothing is sent to a third-party LLM unless you explicitly configure one.',
  },
  {
    question: 'What outputs do I get from an extraction?',
    answer:
      'A complete design-system bundle: design.md (with a grounding lint against measured tokens), W3C DTCG tokens, Tailwind v4 and shadcn/ui themes, Style Dictionary JSON, a Figma variables payload (schema 1.2.0) with component state sets, WCAG audit, motion specs, and up to five downloadable formats.',
  },
  {
    question: 'Which websites can TokenLift extract?',
    answer:
      'Any public website URL, crawled up to the depth you choose (anti-bot blocks fall back to Safe Mode or manual HTML import). For pages behind login, paste a session cookie in the dashboard — it is sent only to that site and never stored.',
  },
  {
    question: 'Can I use TokenLift in CI to detect design drift?',
    answer:
      'Yes. The CLI and the bundled GitHub Action compare a live site against a pinned baseline and fail when the drift score exceeds your threshold. The nightly workflow also tracks real-site fidelity metrics (palette match, preview similarity, text/layout coverage).',
  },
] as const;

const faqJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQS.map((faq) => ({
    '@type': 'Question',
    name: faq.question,
    acceptedAnswer: { '@type': 'Answer', text: faq.answer },
  })),
};

/**
 * FAQ section (server component). Native <details>/<summary> keeps it
 * JS-free, keyboard accessible, and crawlable; JSON-LD mirrors the same Q&A.
 */
export function Faq() {
  return (
    <section id="faq" className="mx-auto max-w-4xl px-4 sm:px-6 py-16 sm:py-20 border-b border-border">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <ScrollReveal>
        <div className="space-y-2">
          <h2 className="font-display text-4xl sm:text-5xl text-foreground text-balance">
            Frequently asked questions
          </h2>
          <p className="text-sm text-muted-foreground text-pretty">
            Everything else about running TokenLift locally, privately, and free.
          </p>
        </div>
      </ScrollReveal>
      <ScrollReveal delay={0.08} amount={0.08}>
        <div className="mt-8">
          {FAQS.map((faq) => (
            <details key={faq.question} className="group border-b border-border py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-foreground marker:hidden [&::-webkit-details-marker]:hidden">
                {faq.question}
                <span
                  aria-hidden="true"
                  className="shrink-0 font-mono text-muted-foreground transition-transform duration-150 group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="pt-2 text-sm leading-relaxed text-muted-foreground text-pretty">
                {faq.answer}
              </p>
            </details>
          ))}
        </div>
      </ScrollReveal>
    </section>
  );
}
