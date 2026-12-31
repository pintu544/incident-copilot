# Incident Copilot — Quackathon write-up

- Live: https://incidentscopilot.xyz
- Demo video: https://youtu.be/RlB5nsNZrQ8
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
   query, 3–5 ranked candidates, and why one route won on auth readiness
   or score.
3. **Live working demo.** https://incidentscopilot.xyz and the seeded demo
   repo. If execute returns 4xx, the trace shows the schema read, the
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
