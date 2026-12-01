# Tokenlift Design System (`DESIGN.md`)

## 1. Visual Direction & Modes
- **Identity:** Elevated Editorial Workbench — archival warm paper paired with crisp hairline drafting rules, authoritative serif display typography, and monospaced technical precision.
- **Surface Modes:**
  - **Persuade (`/`):** Editorial showcase with high-contrast `Instrument Serif` headlines, interactive live workbench proof above the fold, asymmetric Bento architecture, and objection-handling FAQ.
  - **Operate (`/dashboard`, `/extractions/[id]`, `/compare`, `/auth`, `/welcome`):** Clean, distraction-free workspace surfaces without decorative ambient overlays; fast keyboard navigation (`Cmd+K` / `Ctrl+K`), tabular metrics, and immediate state feedback.
  - **Read (`/privacy`, `/terms`):** Comfortable 65–75ch prose measure with clear heading hierarchy.

## 2. Color Tokens (OKLCH)
| Role | Light Mode | Dark Mode | Usage |
| :--- | :--- | :--- | :--- |
| `--background` | `oklch(0.975 0.008 85)` | `oklch(0.155 0.008 60)` | Primary page canvas |
| `--card` | `oklch(0.992 0.004 85)` | `oklch(0.195 0.008 60)` | Elevated cards, drawers, tables |
| `--muted` | `oklch(0.94 0.01 85)` | `oklch(0.25 0.008 60)` | Recessed wells, code panes, pills |
| `--foreground` | `oklch(0.17 0.01 60)` | `oklch(0.95 0.01 85)` | Primary ink |
| `--muted-foreground` | `oklch(0.41 0.015 60)` | `oklch(0.72 0.01 85)` | Secondary labels, captions (AA >= 5.5:1) |
| `--accent` | `oklch(0.52 0.20 35)` | `oklch(0.70 0.19 40)` | Single terracotta signal for primary CTAs & active states |
| `--accent-foreground` | `oklch(0.99 0.005 85)` | `oklch(0.155 0.008 60)` | Text on accent fills |
| `--success` | `oklch(0.47 0.14 155)` | `oklch(0.70 0.13 155)` | WCAG pass, completed states |
| `--warning` | `oklch(0.66 0.16 70)` | `oklch(0.76 0.15 75)` | Drift & medium-severity notices |
| `--destructive` | `oklch(0.54 0.22 27)` | `oklch(0.65 0.20 25)` | Errors and destructive confirmations |
| `--border` | `oklch(0.17 0.01 60 / 14%)` | `oklch(1 0 0 / 13%)` | Crisp 1px structural hairlines |

## 3. Typography & Measure
- **Display (`--font-display`):** `Instrument Serif` (400 normal/italic) — editorial headings, `text-wrap: balance`.
- **Body / UI (`--font-sans`):** `IBM Plex Sans` (400, 500, 600, 700) — `text-wrap: pretty`, 65–75ch max prose measure.
- **Technical / Data (`--font-mono`):** `IBM Plex Mono` (400, 500, 600) — `tabular-nums` for metrics, ratios, hex/OKLCH values, timestamps, and code blocks.

## 4. Radii, Elevation & Motion
- **Radius:** Sharp editorial precision (`--radius: 0.25rem` / `4px`).
- **Elevation:** Layered neutral shadows (`beautiful-shadows` `sm` / `md` / `lg`) in light mode; clean border contrast in dark mode. Never use neon glows or multi-stop purple gradients.
- **Motion:** Compositor-only (`transform`, `opacity`) with exponential ease-out (`cubic-bezier(0.16, 1, 0.3, 1)`), `150–240ms` interaction feedback, `MotionConfig reducedMotion="user"`, and `@media (prefers-reduced-motion: reduce)` fallbacks.
