# Project memory

## Product intent & audience

- Site for HybridAds.ai (business name; matching must treat "HybridAds.ai" and "Hybrid Ads" as equivalent).
- Includes a free "AI Score" tool that checks brand visibility across five AI platforms (ChatGPT, Copilot, Gemini, Grok/xAI, Perplexity).
- Also a portfolio/agency site: filterable "What We've Built" projects and testimonials page.

## Brand personality & voice

- Professional, polished, production-worthy presentation (per `.bolt/prompt`).

## Visual design & UX direction

- Home page has "What We've Built" section with filterable project cards; filter buttons show category counts.
- Multi-page: home, testimonials, AI Score tool.
- AI Score report should degrade gracefully: when a platform is unreachable, show a clear notice and exclude it from the overall score rather than displaying a fake 0%; hide raw billing/API errors from visitors.

## Decisions, constraints & rationale

- SnapScan AI removed from project list and testimonials.
- Filter counts derived from the project list, so updates propagate automatically.
- AI Score fixes:
  - Missing info no longer counts as a match (previously produced a fabricated score, e.g. 83%).
  - Multi-provider design: if OpenAI fails (it powers ChatGPT + Copilot steps), Gemini takes over the website-reading step; service reads business name + services from the target site.
  - Name matching normalizes spacing/punctuation.
  - Report includes per-service debug info on why a service failed.
  - Only Gemini currently functional; OpenAI/xAI need account credits, Perplexity key rejected — account-level issues, not site issues. Gemini results vary run to run.
- Never hardcode or store API keys/tokens; keys live in the service's configured secrets/secure storage.

## Open questions & assumptions

- Assumes project data lives in a shared source used by both home and testimonials pages.
- Unknown: whether removed projects should be deleted from data or only hidden.
- Assumes AI platform credentials will be fixed by the user to re-enable all five platforms.