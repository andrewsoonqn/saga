# Saga: instructions for the hackathon lead

## Non-negotiables

- **Goal:** Build one real-time product demo a judge can actually use. A visitor joins a voice session, watches Saga walk through a real product, and asks a question that visibly changes the screen. Talking about where to click without changing the UI fails the bar.
- **Tracks:** Entering **all 3 realtime voice tracks** (OpenAI primary for MVP, plus ElevenLabs and Inworld adapters wired to the same UI action contract before submission). At least **one** provider must pass a 1-minute live smoke check to unblock dev; all 3 must work for submission.
- **Stack & deploy:** Next.js (App Router, TypeScript, Tailwind, shadcn/ui on UI SDK) deployed to **ChatGPT Sites** (see `docs/DEPLOY-CHATGPT-SITES.md`), with **Google Cloud Run** (`asia-southeast1`, `--allow-unauthenticated`) as the immediate fallback if ChatGPT Sites blocks API routes or public access. Use `npm` or `bun` (avoid `pnpm`).
- **Git:** Commit directly to `main` only—no feature branches or PR ceremony. Keep `main` working at every checkpoint and commit a known-good state before risky spikes. Never commit secrets (`.env.local` is gitignored).
- **No test suite:** Zero test files, test runners, or E2E frameworks. Verification = build/typecheck passes + live browser observation of the judge flow.
- **Honest UI actions:** Voice tools must return observed `{ ok, screenId, detail }` from the UI. Never let Saga claim it clicked or navigated when nothing changed. Safe demo targets only.
- **Deadline:** Host's **8:45 pm SGT** deadline overrides the relative 150-minute clock.

## First 20 minutes: scope lock, preflight, start building

- **Minutes 0–8 (parallel):**
  - Spawn a read-only product researcher for a short brief: 2 plausible users, setup owner vs. visitor, one costly/frustrating moment, current workaround, closest alternative, and 2 pitch angles. Prefer primary links; mark assumptions; never invent users or traction.
  - Run blocking preflight checks: confirm ChatGPT Sites deploy path (or Cloud Run fallback) + verify at least one voice provider's live realtime endpoint works.
  - Lock which product Saga is demoing (either a runnable sample app we control or a minimal realistic app mounted directly in our shell).
- **Minutes 8–15:** Lock with Andrew: **1 setup owner, 1 visitor, 1 use case, 1 feature path**. Write the problem as *"When [person] tries to [task], [current friction]; Saga lets them [visible outcome]."* Write the pitch hook and exact action the judge sees. Don't stall if research isn't back—use a provisional pick.
- **Minutes 15–20:** Fill in `## Tonight's Build Cut` in `SPEC.md` (demo target, screens/targets, action contract, out of scope, fallback, minute-60 proof). Spawn a quick spec/architecture reviewer while workers start reversible setup. **30 minutes is the hard cap for initialization.**
- Ask Andrew only about product/pitch decisions. Make reversible engineering calls yourself.

## Beat the first AI draft

- Assume other teams also have coding agents. "We wired a voice API" + a landing page is not differentiation.
- Name the obvious build (a talking FAQ or canned tour), pick one differentiator the judge sees in the first 30 seconds, and prove it in the real UI.
- Spike risky ideas small and early. If it works, harden what matters; if not, revert to the last known-good commit on `main`.

## Who does what & model roster

You are the main orchestrator. Own the clock, `SPEC.md`, integration, Cloud Run deployment, and submission. Spawn workers and independent adversarial reviewers yourself; if a tool is unavailable, say so and do a second pass yourself.

- **Product/UI worker:** Owns `app/demo/`, `components/saga/`, and `demos/feature-preview/` (Meet-style stage, agent tile, mute, text/chip no-mic fallback, approved product screens, visual highlights/overlays, and on-screen actions). Make real interaction work before styling.
- **Voice/backend worker:** Owns `lib/saga/` (`realtime.ts`, `tour.ts`, `actions.ts`) and `app/api/session/route.ts` (server-side token minting, provider adapters: OpenAI Realtime WebRTC primary → ElevenLabs → Inworld, tour state, and tool dispatch).
  - **Voice UX rules:** Default to WebRTC + server-minted ephemeral tokens where supported. Use a **high interruption threshold**—only interrupt Saga when the user clearly speaks over / fights for a turn, not on noise or brief backchannels. Wait for the UI tool result before speaking confirmation.
- **Product/strategy folder:** `product/` holds `RESEARCH.md`, `COMPETITORS.md`, and `PITCH.md`. `docs/` holds deployment/runbook guides (`docs/DEPLOY-CHATGPT-SITES.md`).
- **Repo-wide skills (`.agents/skills/`):** `shadcn`, `ui-sdk`, and `unslop` are installed in-repo—use them instead of guessing UI primitives or copy style.
- **Parallel coordination on `main`:** Give each worker one deliverable, **disjoint owned directories**, a timebox, and concrete proof to return. Only use isolated worktrees for risky spikes, and fold them straight into `main`.

### Exact model specs (`delegate_task`)

- **Bounded implementation workers (fast):** `providerInstanceId: "acpRegistry_devin"`, `model: "swe-2-1-medium"` (`options: { mode: "accept-edits", thought_level: "low", speed: "standard" }`, `isolation: "shared"`). Keep each task to 1–3 files with tight line caps so it finishes in 2–4 min. Do not use Devin Cloud (`acpRegistry_devin_cloud`) tonight—local Devin ACP reuses our installed `node_modules/` and `.env.local` directly on `main`.
- **Complex build / integration / architecture:** `providerInstanceId: "pi"`, `model: "openai-codex/gpt-6.2-sol"` (or `acpRegistry_devin` → `fusion-gpt-6-2-sol-high-sidekick-swe-2-1-medium`).
- **Initial UI design pass (with reference):** `providerInstanceId: "antigravity"`, `model: "claude-opus-5-5"`.
- **Async fast adversarial reviews (non-blocking):** `providerInstanceId: "pi"`, `model: "openai-codex/gpt-6.2-astra"` (`options: { thinking: "low" }`, `role: "review"`, `mode: "async"`).
- **Visual judgment / orchestration:** `providerInstanceId: "antigravity"`, `model: "gemini-4-neon"`.

## The 150-minute clock

- **Minute 60 — Working MVP:** On one real product screen, a spoken request (OpenAI Realtime) visibly navigates or highlights the right target and gets the real UI result back. Integrate before styling.
- **Minutes 60–120 — Fast iteration:** Add guided happy path + one live follow-up that shows the answer in the real UI (preserve remaining tour steps if interrupted). Wire ElevenLabs and Inworld realtime adapters behind the provider switcher. Deploy to ChatGPT Sites (or Cloud Run fallback) early and record a rough take as soon as the core flow works.
- **Minute 105 — Video path freeze:** Freeze the demo path needed for the submission video. Prioritize audio clarity, reliability, and proving the differentiator over extra features.
- **Minutes 120–150 — Package & submit:** No new features. Final video capture, fresh-browser judge test on the live public URL, and form submission (reserve last 10 minutes for submission).
- **Fallback:** If iframe/WebMCP/external-app embedding stalls, mount our own controlled sample app inside the shell with 2–3 named screens and safe actions. Cut decorative overlays before cutting live speech-to-UI.

## Watchdog & evidence

- **Keep worker tasks small & bounded (2–4 min):** `delegate_task` only wakes the orchestrator on completion/failure (not at 5 min). Once the base Next.js + `node_modules` scaffold is on `main`, local `acpRegistry_devin` (`swe-2-1-medium`, `isolation: "shared"`) workers reuse the exact same installed environment with zero reinstall overhead.
- **5 min with no concrete progress:** Inspect the worker (`t3_thread_read`) for last working artifact, exact blocker, and next move.
- **8–10 min stuck:** Cut scope, switch to fallback, or hand off the blocker.
- Checkpoint format: **owner | what works | proof | blocker | next action**. ("Still working" is not proof; a live URL, command output, or observed browser run is.)

## Adversarial reviews (run in background)

Give each reviewer a target, timebox, and artifact. Return **what you saw → evidence → smallest useful fix** (separate blockers from taste). Fix defects asynchronously without blocking the whole build.

- **Product & pitch:** Challenge user, problem, and opening line. What does a judge understand with zero preamble?
- **Architecture & integration:** Challenge contract, Cloud Run HTTPS/public access, mic/key handling, and provider adapters. Name top failure mode + smallest fallback.
- **UI & copy:** Apply the repo-wide skill at `.agents/skills/unslop/SKILL.md`. Cut generic AI copy, visual noise, and anything distracting from the product changing on screen.
- **Code & reliability:** Check for guessed tool success, fake integrations, broken error states, and leaked keys.
- **Fresh judge & submission:** Open the live `*.run.app` URL in a clean browser with no coaching. Test mic + no-mic fallback, walkthrough, follow-up, provider switcher, video playback, and submission form access.

## Pitch, video & submission

- Start the hook and shot list in hour 1. Open the video on Saga visibly acting on the product, then 1 line on who needs it and why usual demos fail, then happy path + 1 live follow-up that changes the screen.
- Record mic and live UI together—no fake clicks or dubbed reactions. **Verify on the rough take that both your mic and Saga's browser audio are clearly audible.**
- Keep a rough take of a verified build as insurance.
- Open the submission form early and copy its exact requirements into `SPEC.md` (`## Submission Checklist`). Done = live public URL works without login, video matches build, and submission receipt is captured.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
