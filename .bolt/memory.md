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
- AI Score report should degrade gracefully: unreachable platforms get clear notices and are excluded/flagged rather than shown as fake 0%; hide raw billing/API errors from visitors.
- Estimated (stand-in) results must be labeled "est." in the report, with an explanation that they came via Gemini rather than the named platform.
- Show a warning in the report when the tool can't read real business details from the target site.

## Decisions, constraints & rationale

- User prefers free services where possible.
- SnapScan AI removed from project list and testimonials.
- Filter counts derived from the project list, so updates propagate automatically.
- AI Score behavior:
  - Missing info no longer counts as a match (previously fabricated scores).
  - Gemini is the only connected provider with a free tier, so it now serves as stand-in for all five platforms; results are marked estimated.
  - Gemini free tier lacks live web search, so Perplexity-style results are approximations; retry on free-tier rate/busy errors.
  - Name matching normalizes spacing/punctuation.
  - Report includes per-service debug info on why a service failed.
  - Observed variance: same brand scored 100% (thin site-read) then 54%; scoring is unstable run to run. HybridAds.ai's own site scored ~20% (low AI visibility).
- Never hardcode or store API keys/tokens; keys live in the service's configured secrets/secure storage.

## Open questions & assumptions

- Assumes project data lives in a shared source used by both home and testimonials pages.
- Unknown: whether removed projects should be deleted from data or only hidden.
- Real (non-estimated) results for ChatGPT/Copilot/Grok and Perplexity still require account credits / a working Perplexity key.
- Accuracy of stand-in results is limited (no live search, site-read failures); may need refinement for consistency.