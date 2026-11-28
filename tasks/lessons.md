# Saga — Lessons Learned (Repo Memory)

1. **Devin SWE-2.1 speed & thought settings:** Always use `speed: "standard"` (not `"ultrafast"`, which hits quota) and `thought_level: "low"` (not `"medium"`, which burns 30–60s thinking per call and over-engineers 1000-line files). Scope each worker to 1–3 files with explicit line caps.
2. **Watchdog & bounded worker scopes:** `delegate_task` only wakes the orchestrator on completion/failure, never at 5 minutes. Keep each worker deliverable tight (2–4 min) and never bundle one-time `npm install` + doc fetching + multi-file feature work into one giant prompt.
3. **Reuse one local environment:** Once `node_modules`, `components.json`, and Tailwind v4 are committed on `main`, local `acpRegistry_devin` workers with `isolation: "shared"` reuse the installed environment immediately—no Devin Cloud repo-setup overhead needed.
4. **Package manager:** Use `npm` or `bun` only (`pnpm` hangs on this machine).
