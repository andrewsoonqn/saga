# Deploying Saga to ChatGPT Sites

Primary deploy target for tonight's hackathon build. Keep **Google Cloud Run** (`asia-southeast1`, `--allow-unauthenticated`) as our immediate fallback if ChatGPT Sites blocks server-side API routes, secrets, or public judge access.

## Framework
- **Next.js (App Router, TypeScript, Tailwind)** using root `app/`, `components/saga/`, `lib/saga/`, `demos/`.
- Server-side secrets stay strictly in `app/api/session/route.ts` (never exposed to the client bundle).

## Deploy checklist (ChatGPT Sites)
1. **Trigger deploy:** In ChatGPT / Codex (`@Sites`), point to the `saga` repo (`main`) and publish the site.
2. **Set secrets / env vars** (all 5 from `.env.example`):
   - `OPENAI_API_KEY` (required for MVP)
   - `ELEVENLABS_API_KEY` + `ELEVENLABS_AGENT_ID` (required for submission)
   - `INWORLD_API_KEY` + `INWORLD_WORKSPACE` (dedicated demo workspace, required for submission)
   - **Gotcha:** Adding or removing env var keys requires **republishing** the Site for changes to take effect.
3. **Public access for judges:** Set Site access control to **Public / Anyone with link** and verify in an incognito browser that `/demo/<slug>` loads with no ChatGPT login prompt.
4. **HTTPS & mic check:** From the anonymous top-level URL, test both token minting (`POST /api/session`) and actual browser mic capture separately. If an embedded frame blocks mic permissions, link judges directly to the top-level HTTPS URL.
5. **Fallback trigger (10-min cap):** If ChatGPT Sites cannot run `app/api/session/route.ts` or blocks public unauthenticated access, deploy the same Next.js app to **Google Cloud Run** with all 5 env vars bound:
   ```bash
   gcloud run deploy saga --source . --region asia-southeast1 --allow-unauthenticated \
     --set-env-vars "OPENAI_API_KEY=...,ELEVENLABS_API_KEY=...,ELEVENLABS_AGENT_ID=...,INWORLD_API_KEY=...,INWORLD_WORKSPACE=..."
   ```
