# Incident Copilot

Paste a production error and a GitHub repo. The agent searches Produck for a
route per subtask, executes the selected routeIds, and returns a ranked,
cited verdict plus a rollback recommendation (the suspect commit's verified
parent). A human approves everything; nothing auto-executes.

- Live: https://incidentscopilot.xyz
- Demo video: https://youtu.be/RlB5nsNZrQ8 (recorded on the earlier UI;
  the current discovery panel and service summary are on the live site)
- App repo: https://github.com/pintu544/incident-copilot
- Seeded demo repo: https://github.com/pintu544/incident-copilot-demo

Built for Quackathon (theme: "Give your agents the best services for any task").

## Architecture

```mermaid
flowchart TD
  UI[UI] --> API["POST /api/analyze"]
  API --> Search[Produck search]
  Search --> Ranked[Ranked candidate routes]
  Ranked --> Exec[Produck execute]
  Exec --> Quirk[4xx quirk loop: schema fix and retry]
  Quirk --> GH[GitHub commits and diffs]
  Exec --> OSV[OSV]
  Exec --> Exa[Exa]
  Exec --> Vercel[Vercel deployments]
  GH --> Rank[Rule-based ranking]
  OSV --> Notes[Advisory notes]
  Exa --> Filter[Relevance filter]
  Vercel --> Rank
  Rank --> Nebius[Nebius explanations with citation checks]
  Filter --> Nebius
  Notes --> Verdict[Verdict]
  Nebius --> Verdict
```

## How it works
1. Parse the error (message, stack files, packages) in code.
2. Produck `search` ranks candidates inside predefined GitHub/OSV/Exa/Vercel
   integrations (provider ranking is shown for transparency; execute uses
   the provider-scoped route search). The trace and UI show the query, up
   to 5 compatible candidates (often 1), and why one was chosen (auth
   readiness, search score, path fit). Route IDs come from that search,
   not a hardcoded ID table. `connect_required` candidates are rejected.
3. Produck `execute` runs the discovered routeIds. For eligible
   parameter-related 4xx responses (not 401, 403, 404, or 429), the agent
   reads the error and `GET /api/v1/routes/:routeId` schema/quirks, fixes
   the parameters, and retries once. The trace records `fixed and retried`.
   5xx and timeouts retry with backoff, then a labelled direct fallback
   is used. Nothing is faked.
4. Suspect commit = recent commit touching stack-trace files / package.json.
   The verdict cites before/after diff lines and the verified parent SHA.
5. Ranking is rule-based and stable: the suspect commit is first. Nebius
   may explain that ranking (`temperature: 0`); citation checks still apply.
   Security advisories are a separate note, not a runtime cause. Search hits
   that do not mention the repo, stack file, or changed package are dropped.
6. A claim is a `fact` only when it cites an OK suspect-commit or commit-diff
   step whose detail includes the supporting commit or diff evidence.
7. Triage card: copy-ready, or posted to Discord when `DISCORD_WEBHOOK_URL`
   is set.

## Demo
Seeded, labelled incident repo: https://github.com/pintu544/incident-copilot-demo

Use "Try seeded demo incident". Expected mapping:
- suspect commit `9f294fb` swapped guarded `order.customer.email` for
  unguarded `_.get(order, 'customer.contact.email')` and added lodash 4.17.20
- rollback target `7a7e982`

## Services

| Subtask | Path | Real Produck route | Labelled fallback |
| --- | --- | --- | --- |
| Recent commits | GitHub `/repos/{owner}/{repo}/commits` | Yes, after search selects a ready route | Direct `api.github.com` (optional `GITHUB_TOKEN`) |
| Commit diffs | GitHub `/repos/{owner}/{repo}/commits/{ref}` | Yes | Direct `api.github.com` (optional `GITHUB_TOKEN`) |
| Advisories | OSV `/v1/query` | Yes | Direct `api.osv.dev` |
| Upstream search | Exa `/search` | Yes | Hacker News Algolia (direct, labelled) |
| Deployments | Vercel `/v7/deployments` | Yes, exact repo/project match only | GitHub Deployments API (direct, labelled) |
| Ranking explanation | Nebius chat completions | Direct API (not a Produck route) | Rule-based explanation |

## Reliability
- Produck auth status is shown in the UI (`key configured` or `key missing`).
- Discover records each route's `auth_status`. `connect_required` routes are
  rejected, not executed.
- Produck 5xx, 429, and timeouts retry with backoff (search/GET: 1 retry;
  execute: up to 2 retries).
  Each retry and any later fallback is written to the trace.
- A missing or private GitHub repo returns a clear 404 message, not a raw
  `api.github.com 404`.
- Vercel deployments match the exact repo name or `meta.githubRepo` /
  `githubOrg/githubRepo`. Shared prefixes such as `incident-copilot` vs
  `incident-copilot-demo` do not match. Account-scoped preview URLs are
  omitted from the output.
- Fallbacks stay labelled. The agent never invents commits, vulns, or deploys.

## Setup
```bash
npm install
cp .env.example .env.local   # optional; see Env
npm test
npm run build
npm start
```

Required for the full Produck path: `PRODUCK_API_KEY`.
Optional: `NEBIUS_API_KEY` (explanations), `DISCORD_WEBHOOK_URL` (post triage card).

Without `PRODUCK_API_KEY`, the app runs on labelled public fallbacks
(GitHub, OSV, Hacker News); Exa is not run and Vercel falls through to
GitHub Deployments.
Optional `GITHUB_TOKEN` authenticates only that labelled GitHub fallback
(useful when the shared unauthenticated GitHub quota is exhausted).

## Env
`PRODUCK_API_KEY`, `NEBIUS_API_KEY`, optional `DISCORD_WEBHOOK_URL`, optional `GITHUB_TOKEN` for the labelled GitHub fallback.

## Judging criteria
1. **Working product, end to end and useful.** The live app accepts an error
   and repo, shows the suspect commit, before/after diff evidence, rollback
   parent, advisories, and a copy-ready triage card. The seeded demo is the
   shortest path through that flow.
2. **Multi-service workflows on Produck.** When a Produck key and usable
   routes are available, each analysis searches Produck, then executes the
   discovered GitHub, OSV, Exa, and Vercel routeIds. The trace names the
   selected route and auth status. Without a key, labelled direct fallbacks run.
3. **Reliability.** Retries, labelled fallbacks, friendly missing-repo errors,
   exact Vercel matching, citation checks, the 4xx quirk loop, and a visible
   Produck auth state are part of the demo path and covered by tests.

## What wins
From the kickoff deck:
1. **Real multi-API execution.** When a Produck key and usable routes are
   available, GitHub, OSV, Exa, and Vercel run through Produck execute.
   The UI prints a per-service summary (e.g. `GitHub via Produck ✓, OSV
   via Produck ✓, Exa via Produck ✓, Vercel via Produck ✓, fallbacks: N`);
   fallback counts vary by run and are labelled, never hidden.
2. **Creative dynamic discovery.** Each subtask runs a live Produck search.
   Judges can see the query, ranked candidates, and the auth/score reason
   for the chosen route.
3. **Live working demo.** https://incidentscopilot.xyz runs the seeded
   incident end to end. The 4xx quirk loop (read error + schema, fix
   parameters, retry once) is visible in the trace when a provider rejects
   the first call.

## Limitations
- Public GitHub repos only, unless a future authenticated GitHub fallback is
  configured. Private or missing repos return a friendly error.
- Suspect selection looks at the newest commits and stack-file overlap. It
  can miss a cause that landed earlier or outside the traced files.
- Exa/HN hits are kept only when they mention the repo, stack file, or
  changed package. A real upstream outage with generic wording can be dropped.
- Nebius explanations are optional. Ranking does not depend on the model.
- Vercel matching needs deployment metadata or an exact project name. A
  custom project name that differs from the repo will be withheld.
- Rollback is a recommendation to the suspect's parent commit (ancestry
  verified, not a tested-healthy deploy). The app never pushes, reverts,
  or redeploys. Discord posting is a human button press.
- Use sanitized errors only: error text is sent to Produck/Exa, Hacker
  News, and Nebius. Remove credentials and personal data before pasting.
- If some commit-detail reads fail, the verdict is labelled partial
  evidence and confidence is capped at medium.

## Licence
MIT. See [LICENSE](LICENSE).
