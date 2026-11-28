# Saga — Competitors & Positioning

> Primary sources: `raykolabs.com`, `verspa.ai`, `navattic.com`, `storylane.io`, `karumi.ai`, `naoma.ai`. Assumptions marked `[Assumption]`.

## Direct AI demo-agent competitors
- **Rayko (`raykolabs.com`):** AI sales demo and support agent. Talks to a prospect via voice/text while operating the company's actual web app in a browser (clicking menus, switching tabs, highlighting features) and handing off transcripts + qualification context to sales reps.
- **Verspa (`verspa.ai`):** AI buyer-aware sales demo agent. Opens live product workspaces on the first ask, walks through the app, takes a detour for a buyer's question (navigating backward/forward), gracefully admits gaps when outside approved knowledge, and picks up where it left off.
- **Karumi (`karumi.ai`) & Naoma (`naoma.ai`):** Emerging AI voice/video demo agents layering conversational narration on top of product walkthroughs.

## Adjacent interactive-demo incumbents
- **Navattic (`navattic.com`):** HTML/DOM front-end capture tours for mid-market/enterprise B2B with CRM integrations and newer AI copilot/agent add-ons. Linear by default; heavy setup.
- **Storylane (`storylane.io`):** PLG-focused HTML/screenshot tours with AI voiceovers and conversational buyer hub (`RepX`). Still centered on pre-captured static flows.
- **Arcade (`arcade.software`):** Fast Chrome-extension micro-demos with pan/zoom and voiceover. Great for changelogs, not live conversational Q&A on a real UI.
- **Demostack / Reprise / Walnut:** Full backend/data sandbox cloning for enterprise sales engineers. Heavy maintenance, built for human-led calls rather than autonomous voice demos.

## Why Saga can stand out in the first 30 seconds
- **Real UI + honest visual actions (no talking FAQ, no brittle blind clicks):** Saga operates real UI components directly (with `ui-sdk` / structured action contracts that return observed UI state) and pairs voice with clear on-screen highlights/overlays in a Meet-style stage.
- **Detour-safe guided tour:** Like Verspa, Saga follows a scoped happy path, takes a live spoken detour when the visitor asks a question—**visibly changing the screen to prove the answer**—and preserves the remaining walkthrough steps to resume cleanly.
- **Developer-native setup (vision):** Built around a repo's real components + a simple `brief.md` + `manifest.ts`, rather than fragile third-party browser recordings. `[Assumption: repo ingestion is vision; tonight proves the live runtime on one real product.]`
