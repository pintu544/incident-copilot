# Incident Copilot — Quackathon write-up

- Live: https://incidentscopilot.xyz
- Demo video: https://youtu.be/RlB5nsNZrQ8 (earlier UI; current discovery
  panel + service summary are on the live site — re-record if time allows)
- Repo: https://github.com/pintu544/incident-copilot
- Seeded demo repo: https://github.com/pintu544/incident-copilot-demo
- Close: 1 Jan 2027, 20:00 IST

## What it does
Incident Copilot takes a production error and a GitHub repo, uses Produck
`search` to pick a route per subtask, then Produck `execute` to run GitHub
commits and diffs, OSV, Exa, and Vercel deployments. The verdict names the
suspect commit first, cites before/after diff evidence, and recommends
rolling back to that commit's verified parent. A human approves the
rollback. Nothing auto-executes.

On the seeded demo, suspect `9f294fb` maps to rollback target `7a7e982`.

## Judging criteria
1. **Working product, end to end and useful.** Paste the error or run the
   seeded demo. The UI returns ranked causes, diff evidence, advisories,
   rollback, trace, and a triage card.
2. **Multi-service workflows on Produck.** Search selects routes by auth
   readiness; execute runs those routeIds across GitHub, OSV, Exa, and
   Vercel. Fallbacks are labelled in the trace.
3. **Reliability.** The app retries Produck 5xx/timeouts, records retries
   and fallbacks, shows Produck auth status, returns a friendly error for
   missing or private repos, and matches Vercel deployments to the exact
   repo.

## What wins
1. **Real multi-API execution.** The verdict page shows a per-service
   summary of GitHub, OSV, Exa, and Vercel via Produck, plus the fallback
   count.
2. **Creative dynamic discovery.** The discovery panel lists each search
   query, up to 5 compatible candidates (often 1), and why one route won
   on auth readiness or score. Provider ranking is shown; execute uses
   the provider-scoped route search inside predefined integrations.
3. **Live working demo.** https://incidentscopilot.xyz and the seeded demo
   repo. If execute returns an eligible parameter 4xx (not 401/403/404/429) and
   a supported rewrite exists, the trace shows the schema read, the
   parameter fix, and `fixed and retried`.

## Demo script
1. Open https://incidentscopilot.xyz and run "Try seeded demo incident".
2. Read the top verdict: suspect `9f294fb`, before/after checkout diff,
   rollback to `7a7e982`.
3. Show the per-service summary, discovery candidates, advisories, then
   the trace: Produck search ranking, execute, any `fixed and retried`
   quirk, labelled fallbacks if any.
4. Copy the triage card. Human approval is required.

## Links
- Live app: https://incidentscopilot.xyz
- Video: https://youtu.be/RlB5nsNZrQ8
- Demo repo: https://github.com/pintu544/incident-copilot-demo

## Filing checklist (1 Jan, file only on Pintu's go)
- Tests 49/49 at filing commit; live seeded run re-verified before filing
  (suspect 9f294fb first, rollback 7a7e982). Produck can 504 intermittently:
  fallbacks are labelled and the verdict still returns; pre-warm once,
  wait ~30s and re-run if the trace is all-fallback.
- Fallbacks are labelled in trace: Hacker News + GitHub Deployments are
  direct checks; Nebius explanation is a direct API, ranking is rule-based.
- X post already published 31 Dec: status 2138667177402302780 (@AnuragKuma47439).
- Organiser form: https://hack.produck.dev/quack/ — check signed-in
  countdown/fields in browser before filing; deadline 1 Jan 20:00 IST.
- After filing: test every filed link (live, repo, demo repo, video).
