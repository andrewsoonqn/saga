# Saga — Lessons Learned (Repo Memory)

1. **Devin SWE-2.1 speed setting:** Always use `speed: "standard"` (not `"ultrafast"`) on `acpRegistry_devin` (`swe-2-1-medium`) to avoid quota exhaustion errors.
2. **Watchdog & bounded worker scopes:** `delegate_task` only wakes the orchestrator on completion/failure, never at 5 minutes. Keep each worker deliverable tight (2–4 min) and never bundle one-time `npm install` + doc fetching + multi-file feature work into one giant prompt.
3. **Reuse one local environment:** Once `node_modules`, `components.json`, and Tailwind v4 are committed on `main`, local `acpRegistry_devin` workers with `isolation: "shared"` reuse the installed environment immediately—no Devin Cloud repo-setup overhead needed.
4. **Package manager:** Use `npm` or `bun` only (`pnpm` hangs on this machine).
