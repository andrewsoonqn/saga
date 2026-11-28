# Saga — Judging Panel & Alignment

## Judges

1. **Pranay Periwal** — Founding PM at Color (personal AI with face & voice running calendar, inbox, and day); co-founder of Tova (6,000-member club run largely on agents).
   - **Cares about:** Reliability over flash (*"the four hundredth email"*), narrow permissions that earn trust, software knowing when to step back.
   - **How Saga lands:** Honest observed UI state (`@ui-sdk/react/agent` returns real `{ ok, screenId, detail }`, never fakes a click) + a live **`data-agent-confirm` permission guardrail** where Saga pauses and asks the human before an irreversible action.

2. **Brian Cox** — Senior Director of FDE at Inworld (Singapore); ex-AAA game programmer (Halo Wars 2, Far Cry 5); likely judging the Inworld track.
   - **Cares about:** Characters that feel alive, real interactivity, genuine use of Inworld realtime voice.
   - **How Saga lands:** Alive Meet-style agent tile + live visual spotlight/pointer overlays synced to real UI actions + genuine **Inworld** realtime adapter wired to the exact same UI action contract as OpenAI and ElevenLabs.

3. **Priscilla Looi** — Assistant Director (Learning & Alumni) at SGInnovate; 17 years in curriculum design & adult education; likely weighing **Best Real World Impact**.
   - **Cares about:** Real-world usefulness, who it helps, learning / coaching / onboarding that actually teaches a person to do a real task.
   - **How Saga lands:** Frame Saga as a **hands-on interactive product guide / onboarding coach**—structured step-by-step walkthrough (like a mini curriculum), detour-safe live Q&A that shows the answer on the real screen, and clean resumption of remaining steps.
