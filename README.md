# Incident Copilot

Paste a production error + GitHub repo. An agent picks the best service per
subtask via **Produck `search`/`execute`** (no hardcoded API wrappers for the
discovery step) and returns ranked, cited root-cause hypotheses plus a
rollback recommendation. Human approves everything; nothing auto-executes.

Built for Quackathon (theme: "Give your agents the best services for any task").

## How it works
1. Parse the error (message, stack files, packages) in code.
2. Produck `search` discovers routes per subtask: GitHub commits, OSV query,
   Exa search, Vercel deployments.
3. Produck `execute` calls OSV + Exa + authenticated GitHub commits +
   Vercel deployments live (verified 31 Dec 2026: GitHub commits and
   Vercel `/v7/deployments`, `/v10/projects`, `/v2/user` all
   `auth_status: ready`, execute 200; GitHub body wraps commits as
   `{commits:[...]}`). If a route ever drops back to
   `connect_required`, the trace shows the auth status and labels that
   step unavailable. Nothing is faked.
4. Suspect commit = recent commit touching stack-trace files / package.json;
   changed dependencies are checked on OSV.
5. Nebius ranks hypotheses; every claim must cite a trace step or it is
   rejected and rule-based synthesis is used instead.
6. Triage card: copy-ready, or posted to Discord when the server env
   `DISCORD_WEBHOOK_URL` is set.

## Demo
Seeded, labelled incident repo: https://github.com/pintu544/incident-copilot-demo
(good commit → bad lodash commit → docs). Use "Try seeded demo incident".

## Env
`PRODUCK_API_KEY`, `NEBIUS_API_KEY`, optional `DISCORD_WEBHOOK_URL`.

## Run
`npm install && npm test && npm run build && npm start`
