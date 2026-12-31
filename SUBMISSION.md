# Incident Copilot — Quackathon submission pack

Submit by 1 Jan 2027 20:00 IST, only on Pintu's go. Nothing filed yet.

- Live: https://incidentscopilot.xyz
- Repo: https://github.com/pintu544/incident-copilot
- Seeded demo repo (labelled): https://github.com/pintu544/incident-copilot-demo

## Write-up (paste-ready)
Incident Copilot gives your agent the best service for each subtask of an
incident. Paste a production error and its GitHub repo: Produck `search`
discovers routes per subtask and selects by auth readiness (connect_required
candidates are rejected in the visible trace), then Produck `execute` runs the
discovered routeIds — GitHub commits and commit diffs, OSV vulnerability
checks, Exa upstream search, and repo-matched Vercel deployments. Nebius
ranks root-cause hypotheses; every claim must cite a trace step or it is
rejected for rule-based synthesis. The rollback call is the suspect commit's
verified parent, for a human to approve — nothing auto-executes. Fallbacks
are labelled, never faked; the demo incident is seeded and labelled.

## Demo script (<3 min, own voice)
1. (0:00) "Production is down. I paste the error and repo — or run the seeded demo."
2. Click "Try seeded demo incident". While it runs: "Produck search is choosing
   routes by auth readiness; execute will run exactly those routeIds."
3. Verdict: read top hypothesis + pending decision (rollback to suspect's parent).
4. Trace: point at Discover (selected/rejected), GitHub commits + diffs via
   Produck, OSV lodash vulns, Exa, Vercel matched deployments.
5. Copy triage card / post to Discord. "Human approves. Nothing auto-executes."
Pre-warm: run once ~1 min before recording. Do not claim open-ended discovery
beyond what the trace shows.

## X post (Best X post prize — Pintu posts, copy-paste)
Built Incident Copilot for @tryproduck Quackathon: paste a production error,
Produck search picks the best route per subtask, execute runs it — GitHub
commits, OSV, Exa, Vercel — and every root-cause claim must cite the trace.
Rollback = suspect's verified parent, human approves. Live:
https://incidentscopilot.xyz #Quackathon
(@tryproduck handle verified 31 Dec via Produck's X profile mirrors.)

## Checklist
- [ ] Record own-voice demo <3 min, upload, check audio plays
- [ ] Screenshot verdict + trace for thumbnail/gallery
- [x] Submission route confirmed 31 Dec: submit on the portal
      https://hack.produck.dev/quack/ (signed in GitHub pintu544). Kickoff
      deck confirms 48h, close 1 Jan 2027 20:00 IST, results 4 Jan; the
      public portal page still shows stale 24h text — deck wins, but check
      the signed-in countdown/form fields in browser before filing.
- [ ] File only on Pintu go; test every filed link after
