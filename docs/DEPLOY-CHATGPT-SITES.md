# Deploying Saga to ChatGPT Sites

Primary deploy target for tonight's hackathon build. Keep **Google Cloud Run** (`asia-southeast1`, `--allow-unauthenticated`) as our immediate fallback if ChatGPT Sites blocks server-side API routes, secrets, or public judge access.

## Framework
- **Next.js (App Router, TypeScript, Tailwind)** using root `app/`, `components/saga/`, `lib/saga/`, `demos/`.
- Server-side secrets stay strictly in `app/api/session/route.ts` (never exposed to the client bundle).

## Deploy checklist (ChatGPT Sites)
1. **Trigger deploy:** In ChatGPT / Codex (`@Sites`), point to the `saga` repo (`main`) and publish the site.
2. **Set secrets / env vars** (see `.env.example` for names):
   - `OPENAI_API_KEY` (required for MVP)
   - `ELEVENLABS_API_KEY` (required for submission)
   - `INWORLD_API_KEY` (required for submission)
   - **Gotcha:** Adding or removing env var keys requires **republishing** the Site for changes to take effect.
3. **Public access for judges:** Set Site access control to **Public / Anyone with link** and verify in an incognito browser that `/demo/<slug>` loads with no ChatGPT login prompt.
4. **HTTPS & mic check:** Confirm the published `*.openai.chatgpt.site` URL serves over HTTPS, grants browser mic permission, and `POST /api/session` returns an ephemeral token (never a raw API key).
5. **Fallback trigger (10-min cap):** If ChatGPT Sites cannot run `app/api/session/route.ts` or blocks public unauthenticated access, deploy the same Next.js app to **Google Cloud Run**:
   ```bash
   gcloud run deploy saga --source . --region asia-southeast1 --allow-unauthenticated
   ```
