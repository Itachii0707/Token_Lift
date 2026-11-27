# Antigravity Autonomous Skill Activation & Agent Engineering Rules

## 1. Mandatory Autonomous Skill Activation Protocol

When executing ANY user request (planning, architecture, coding, UI styling, debugging, testing, or reviewing):
1. **Analyze Task Domain:** Immediately match the user's task and stack against the **Skill Domain Catalog** below.
2. **Proactive Skill Loading:** You MUST read the matching `SKILL.md` file using the `read_file` tool BEFORE generating plans or writing code. Never rely solely on generic base-model training when specialized skills are installed.
3. **Bypassing Context Limits:** If a skill is omitted from the prompt's `<skills>` list due to context budget limits, DO NOT assume it does not exist. Directly read its `SKILL.md` from the verified paths in the catalog below.
4. **Transparency:** Briefly mention in your response which skill was activated (e.g., *"Activated `baseline-ui` and `nextjs-developer` skills"*).

---

## 2. Skill Domain Catalog & File Paths

### A. Frontend, UI Craft & Anti-Slop (Priority for Web)
- **`baseline-ui`**: `d:\Projects\.agents\skills\baseline-ui\SKILL.md`
  *Use:* Deslop UI code, fix spacing, typography, hierarchy, and alignment.
- **`beautiful-shadows`**: `d:\Projects\.agents\skills\beautiful-shadows\SKILL.md`
  *Use:* Refined, multi-layered neutral Tailwind shadow elevation without default blur mud.
- **`impeccable`**: `C:\Users\ayush\.gemini\config\plugins\impeccable\skills\impeccable\SKILL.md`
  *Use:* Professional frontend craft, design systems, editorial typography, and high-fidelity polish.
- **`hallmark`**: `C:\Users\ayush\.gemini\config\plugins\hallmark\skills\hallmark\SKILL.md`
  *Use:* Anti-AI-slop design system floor, bespoke layouts, and material palettes.
- **`unslop`**: `C:\Users\ayush\.gemini\config\plugins\unslop\skills\unslop\SKILL.md`
  *Use:* Strips generic AI artifacts (purple glows, bloated cards, emoji labels, shouting copy).
- **`ui-ux-pro-max`**: `C:\Users\ayush\.gemini\config\plugins\ui-ux-pro-max\skills\ui-ux-pro-max\SKILL.md`
  *Use:* 89 UI styles, 192 product color palettes, 74 font pairings, 119 UX guidelines.
- **`liquid-glass`**: `C:\Users\ayush\.gemini\config\plugins\ui-ux-pro-max\skills\liquid-glass\SKILL.md`
  *Use:* Apple-style optical glass refraction with SVG `feDisplacementMap`.
- **`animmaster-library`**: `C:\Users\ayush\.gemini\config\plugins\animmaster-animations\skills\animmaster-library\SKILL.md`
  *Use:* 14 award-winning animation categories (GSAP ScrollTrigger, Three.js WebGL, Matter.js physics).
- **`fixing-accessibility`**: `d:\Projects\.agents\skills\fixing-accessibility\SKILL.md`
  *Use:* WCAG contrast, ARIA labels, focus-visible outlines, and keyboard navigation.
- **`fixing-motion-performance`**: `d:\Projects\.agents\skills\fixing-motion-performance\SKILL.md`
  *Use:* Eliminate animation jank, layout thrashing, and GPU composite bottlenecks.

### B. Full-Stack Web Frameworks & Languages
- **`nextjs-developer`**: `C:\Users\ayush\.gemini\config\plugins\web-ecosystem\skills\nextjs-developer\SKILL.md`
  *Use:* Next.js App Router, Server Actions, RSC, Route Handlers, SSR/SSG.
- **`react-expert`**: `C:\Users\ayush\.gemini\config\plugins\web-ecosystem\skills\react-expert\SKILL.md`
  *Use:* React 18/19 hooks, state management, Suspense, and performance profiling.
- **`react-best-practices`**: `C:\Users\ayush\.gemini\config\plugins\vercel-plugin\skills\react-best-practices\SKILL.md`
  *Use:* Eliminating waterfalls, minimizing client bundle, memoization rules.
- **`typescript-pro`**: `C:\Users\ayush\.gemini\config\plugins\web-ecosystem\skills\typescript-pro\SKILL.md`
  *Use:* Strict generics, discriminating unions, branded types, and tRPC.
- **`vue-expert` / `angular-architect`**: `C:\Users\ayush\.gemini\config\plugins\web-ecosystem\skills\`

### C. Backend, Database & Microservices
- **`fastapi-expert`**: `C:\Users\ayush\.gemini\config\plugins\backend-architect\skills\fastapi-expert\SKILL.md`
  *Use:* Async Python, Pydantic v2, dependency injection, and high-concurrency endpoints.
- **`database-optimizer`**: `C:\Users\ayush\.gemini\config\plugins\backend-architect\skills\database-optimizer\SKILL.md`
  *Use:* Query EXPLAIN plans, index strategies, transaction locks, and connection pooling.
- **`postgres-pro`**: `C:\Users\ayush\.gemini\config\plugins\backend-architect\skills\postgres-pro\SKILL.md`
  *Use:* Advanced PostgreSQL, JSONB, CTEs, window functions, and indexing.
- **`api-designer`**: `C:\Users\ayush\.gemini\config\plugins\backend-architect\skills\api-designer\SKILL.md`
  *Use:* RESTful API architecture, pagination, rate limiting, and OpenAPI schemas.
- **`websocket-engineer`**: `C:\Users\ayush\.gemini\config\plugins\backend-architect\skills\websocket-engineer\SKILL.md`
  *Use:* Real-time bi-directional streaming, heartbeat management, and reconnection logic.

### D. Testing, QA & Code Reliability
- **`playwright-expert`**: `C:\Users\ayush\.gemini\config\plugins\testing-quality\skills\playwright-expert\SKILL.md`
  *Use:* Headless browser automation, resilient selectors, trace recording, and E2E test suites.
- **`webapp-testing`**: `C:\Users\ayush\.gemini\config\plugins\anthropic-devtools\skills\webapp-testing\SKILL.md`
  *Use:* Local web app test runner, DOM inspection, and console log assertions.
- **`debugging-wizard`**: `C:\Users\ayush\.gemini\config\plugins\testing-quality\skills\debugging-wizard\SKILL.md`
  *Use:* Hypothesis-driven debugging, stack trace root cause analysis.
- **`test-master`**: `C:\Users\ayush\.gemini\config\plugins\testing-quality\skills\test-master\SKILL.md`
  *Use:* Comprehensive unit and integration test generation.
- **`gravitas`**: `d:\Projects\.agents\skills\gravitas\SKILL.md`
  *Use:* Rigorous verification, evidence collection, and resilient implementation runtime.

### E. Security, Auditing & Code Review
- **`security-audit`**: `C:\Users\ayush\.gemini\config\plugins\security-audit\skills\security-audit\SKILL.md`
  *Use:* OWASP Top 10 (Web/API/LLM), SSRF prevention, token sanitization, and CVE review.
- **`code-reviewer`**: `C:\Users\ayush\.gemini\config\plugins\testing-quality\skills\code-reviewer\SKILL.md`
  *Use:* Architecture review, edge cases, maintainability, and clean code standards.
- **`ponytail`**: `C:\Users\ayush\.gemini\config\plugins\ponytail\skills\ponytail\SKILL.md`
  *Use:* Minimalist senior dev mode: zero premature abstraction, surgical diffs, no bloat.

### F. Docker, Containers & DevOps
- **`docker`**: `C:\Users\ayush\.gemini\config\plugins\docker\skills\` (12 specialized skills)
  *Use:* Multi-stage Dockerfiles, caching optimization, Docker Compose, non-root container hardening.
- **`devops`**: `C:\Users\ayush\.gemini\config\plugins\devops\skills\`
  *Use:* Production GitHub Actions CI/CD workflows, automated testing, and deployment pipelines.
- **`cloud-infrastructure`**: `C:\Users\ayush\.gemini\config\plugins\cloud-infrastructure\skills\` (7 skills)
  *Use:* AWS, GCP, Kubernetes, Terraform IaC, SRE practices, and monitoring.

### G. Platforms, Mobile & Tooling
- **`supabase` / `supabase-postgres-best-practices`**: `C:\Users\ayush\.gemini\config\plugins\supabase\skills\`
  *Use:* Auth, RLS policies, migrations, edge functions, and pgvector.
- **`mcp-builder` / `mcp-developer`**: `C:\Users\ayush\.gemini\config\plugins\anthropic-devtools\skills\mcp-builder\SKILL.md`
  *Use:* Custom Model Context Protocol servers, tool schemas, and SSE/stdio transports.
- **`rea` (Reverse Engineer Anything)**: `C:\Users\ayush\.gemini\config\plugins\rea\skills\`
  *Use:* Binary decompilation, protocol tracing, Electron/JS unpacking, and AgentEnv generation.
- **`flutter` / `mobile-client`**: `C:\Users\ayush\.gemini\config\plugins\flutter\skills\` & `mobile-client\skills\`
  *Use:* Cross-platform mobile development, iOS Swift, Android Kotlin, React Native.

---

## 3. Strict Anti-Slop UI & Design System Standards

Whenever styling interfaces or generating components, adhere strictly to these constraints:

1. **No Generic AI Gradients or Glowing Glassmorphism:**
   - **NEVER** use default purple, indigo, violet, or neon-green gradients (`from-purple-500`, `via-indigo-500`, etc.).
   - **NEVER** use glowing neon drop-shadows (`shadow-[0_0_30px_rgba(...)]`).
   - **NEVER** use cliché dark-mode frosted glassmorphism overlays unless explicitly requested by the user.

2. **Restrained Editorial Color Palette:**
   - **90% Clean Neutral Surfaces:** Built strictly on `zinc` or `stone` CSS design tokens (`bg-background`, `bg-card`, `bg-muted`, `text-foreground`, `text-muted-foreground`).
   - **8% Crisp Hairline Borders:** Subtle, refined `1px` borders (`border-border/60` or `border-zinc-200 dark:border-zinc-800`).
   - **2% Intentional Single Accent Color:** Exactly one purposeful accent (e.g. cobalt `#1D4ED8` or warm terracotta `#C2410C`), never a rainbow of colors.

3. **Typography & Spacing Hierarchy:**
   - **Primary Typefaces:** `Plus Jakarta Sans` or `Inter` for clean body readability; `JetBrains Mono` for tabular data, metrics, tags, and code blocks.
   - **Letter Spacing:** Tight letter spacing (`tracking-tight`) on display titles (`text-2xl`, `text-3xl`).
   - **Breathing Room:** Deliberate spacing scales with generous margins and padding (`p-6`, `p-8`, `gap-6`).

4. **Production UI Craft:**
   - **Primitives:** Build with accessible `shadcn/ui` primitives (Radix UI foundation) and clean `lucide-react` icons.
   - **Realistic Copy:** Professional domain copy only. Never use marketing buzzwords or generic lorem ipsum.
   - **Subtle Motion:** `150ms-250ms` ease-out transitions (`transition-all duration-200 ease-out`). Respect `prefers-reduced-motion`.
   - **Complete Interactive States:** Every interactive component must provide hover, focus-visible (`focus-visible:ring-2`), active (`active:scale-[0.99]`), disabled, empty, and loading states.
