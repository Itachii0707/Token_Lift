# Security Policy

## Reporting a vulnerability

Please report vulnerabilities privately via GitHub Private Vulnerability
Reporting: <https://github.com/Itachii0707/Token_Lift/security/advisories/new>

Do not open a public issue for security bugs. We aim to acknowledge reports
within 72 hours and to ship a fix or mitigation as quickly as the severity
allows.

## Scope notes

- Scraped target sites are untrusted input: SSRF guards, size caps, and
  SVG sanitization are security-critical paths.
- Set `AUTH_SECRET` (≥32 characters) in every non-local deployment.
- Set `CRON_SECRET` to enable `/api/cron/*` endpoints (they fail closed with
  503 when unset).
- `FREE_LLM_ENABLED=true` opts in to sending extracted digests to a
  third-party LLM; leave it `false` unless that is intentional.
