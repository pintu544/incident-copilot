# Incident Root-Cause & Rollback Copilot — SPEC (Quackathon, plan only)
Deadline 1 Jan 2027 8pm IST. Theme: best services per task via Produck search/execute. NO simulator, NO fake data.

## Problem / user
On-call dev pastes real production error + repo (owner/repo) + optional deploy URL/time. Agent dynamically discovers services via Produck and returns ranked root-cause hypotheses with evidence + rollback recommendation. Human approves any action; nothing auto-executes.

## Real data flow (each step: Produck search → execute, trace shown)
1. Parse error: extract package names, versions, file paths, timestamps (code, not LLM guess).
2. GitHub (Produck): recent commits/PRs touching implicated files/packages, releases. Known risk: Produck shared-IP GitHub 403 seen 30 Dec → honest labelled direct fallback.
3. OSV (Produck, verified live in AdoptGate): CVEs for changed deps/versions.
4. Hacker News + Exa/Tavily (Produck): upstream outage / known issue search for error string.
5. Deployments: GitHub Deployments API (public) first; Vercel via Produck ONLY if provider auth works in probe — else labelled unavailable, never faked.
6. Synthesis: Nebius LLM ranks hypotheses; every claim cites a trace step; fact vs hypothesis labelled.
7. Output: triage card + rollback recommendation (exact commit/deploy to revert to, why) + copy-ready Discord/Slack text. Posting to Discord only if Pintu provides webhook (his step).

## Probe gate (slice 0, before build)
Verify via Produck search/execute with existing PRODUCK_API_KEY (Doppler): github commits, osv query (done), hackernews search, exa/tavily search, vercel deployments auth, discord post auth. Any provider failing auth → cut or labelled fallback; plan re-scored.

## Non-goals
No auth/DB, no auto-rollback execution, no simulated incidents/logs, no invented telemetry. Demo uses a real repo + real recent error/commit history (Pintu picks repo).
## Risks
GitHub rate limit; Vercel/Discord auth; LLM hallucination → citation-required schema, reject uncited claims; credits cap + cache labelled.
