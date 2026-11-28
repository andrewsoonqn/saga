# Saga

## Tonight's Build Cut (Locked)

- **Setup owner:** Founder / Product Lead shipping a new feature preview (provides real UI components + `brief.md` + `manifest.ts`).
- **Visitor:** New user or B2B buyer evaluating the feature live without waiting for a sales call or watching a passive Loom video.
- **Problem statement:** *When a visitor tries to understand a new product feature, they either watch a passive video or get dropped into a complex settings screen; Saga walks them through the live UI by voice, takes spoken detours to show answers on screen, and earns trust by pausing before irreversible actions.*
- **Pitch first line:** *"Don't send another stale Loom or a talking FAQ—Saga joins your visitor in a live Meet-style session, operates your real product UI while explaining it, detours to show answers on screen, and resumes right where it left off."*
- **Exact action judge sees in first 30s:** Visitor clicks *Join Demo* → Saga speaks, draws a live visual spotlight/arrow onto the product UI, switches tabs, toggles a real `@ui-sdk/react` switch, and confirms only after observing the real UI state change.
- **Outer stage (Saga):** Google Meet-style shell with a browser-inside-a-browser product viewport (left ~75%), live agent tile + visible walkthrough checklist + provider switcher (right ~25%), bottom bar (Start/End, Mute/Unmute, Reset, no-mic text/chip fallback), plus **live visual annotations (spotlight/arrow callouts)** and integrated inline cards (e.g., confirmation / generative summary card).
- **Inner demo target (`demos/feature-preview/product/`):** Ultra-simple 2-tab **AI Inbox Rules** feature preview built on `@ui-sdk/react` + `shadcn` (2-second judge comprehension), wired with both `@ui-sdk/react/agent`'s `createAgent` (for Saga's voice loop in all browsers) and `registerTools(agent, { allow })` (live **WebMCP** registration when `document.modelContext` is present):
  - **Tab 1 (`rules` — Rules):** Switch `Auto-draft replies`, Switch `Require approval for external emails`, Button `Publish Live` (gated with `data-agent-confirm` so Saga must ask human confirmation).
  - **Tab 2 (`preview` — Preview):** 3 sample emails whose live outcome badges (`Auto-draft` vs. `Held for approval`) update immediately when a rule switch changes.
- **Guided walkthrough + live detour:**
  1. `rules`: Spotlight *Auto-draft replies* and explain narrow draft-only defaults.
  2. `rules`: Toggle *Auto-draft replies* ON (observed UI state returned) and show *Require approval for external emails* stays ON.
  3. `preview`: Switch to *Preview* to prove how external vs. internal emails are handled.
  - **Mid-tour detour:** Visitor interrupts (*"Wait—will this email external clients by mistake? And can you publish this live?"*). Checklist marks **Detour (remaining steps preserved)** → Saga jumps to `preview` to spotlight the held external email, attempts `Publish Live` → triggers `data-agent-confirm` human approval card → asks to resume the remaining walkthrough step.
- **Voice providers (all 3 tracks):**
  1. **OpenAI Realtime** (primary for MVP at min 60, WebRTC + ephemeral token)
  2. **ElevenLabs Realtime** (adapter wired to same action contract)
  3. **Inworld Realtime** (adapter wired to same action contract)
- **Out of scope tonight:** Live arbitrary repo ingestion, external third-party URL embedding, real email/invite mutations, auth/accounts, test suites.
- **Fallback:** Keep the 2-tab controlled product mounted directly in Next.js; cut decorative overlays before cutting live speech-to-UI.
- **Minute-60 proof:** Live spoken request (OpenAI Realtime) visibly navigates or highlights a real `@ui-sdk/react` control and returns observed `{ ok, screenId, detail }` before Saga speaks confirmation.

## Frontend ↔ Voice Action Contract (Starter)

All 3 voice providers call the same 4 UI tools so Saga acts on the real interface instead of just describing it:

```ts
export type ActionResult = {
  ok: boolean;
  screenId: string;
  detail: string; // observed UI change or exact error
};

export interface SagaUiBridge {
  get_screen_state(): { screenId: string; title: string; targets: string[]; summary: string };
  navigate(screenId: string): ActionResult;
  highlight(targetId: string, label?: string): ActionResult;
  click(targetId: string): ActionResult;
}
```

- Every tool call must wait for the UI to apply the change and return observed `{ ok, screenId, detail }`.
- Interruption policy: high threshold—only interrupt Saga when the visitor clearly speaks over / fights for a turn.
- No-mic fallback: small text input + 2–3 clickable sample questions wired to the exact same agent/tool loop.

---

## Product Vision & Working Notes

Working notes for the real-time product demo. These are the product ideas as discussed, lightly cleaned, not a locked MVP or a prescribed architecture.

### What I see Saga doing

The way I envision this is that there's just a repository we pass to the AI. The AI analyzes the repository, uses the actual UI components, and builds out the app for the demo. I want the demo to use the product's real interface, rather than have the AI just describe it.

Another part is that the agent needs a lot of context about what the product actually is. That can just be a Markdown file to start. After a while, the agent could also analyze the report and get the idea of what the product is. The source repo gives it the interface; the product context tells it what the product does and why someone would use it.

Often we aren't trying to demo the whole product. The agent should get from the person setting it up what the demo is and how much of the product it should cover. Scope that to features. My best way of representing this right now is the happy path: walk the visitor through what they can do. Even more so, we can tailor that walkthrough to the visitor's actual use case rather than show everyone the same steps.

### What the agent can show and do

I think the agent should have a few tools so it can show things, not just talk about them.

- Start with being able to render generative UI.
- Be able to draw shapes or arrows on the demo screen so the visitor knows exactly what it is pointing at.
- Click around and interact with the actual product.
- Not every product will have MCP or WebMCP, and that's fine. It shouldn't be a requirement for Saga in general. For the hackathon demo, maybe we pick a product that has WebMCP, or use one we control and expose the actions we need. That would make it easier for the AI to interact with it. This is a demo option, not a settled architecture.

### How the walkthrough goes

- The AI walks the visitor through the scoped product flow. For the first version, assume they mostly let it finish the walkthrough rather than interrupting every step.
- If the visitor does interrupt, the agent can go back to the list of tasks it wanted to go through and show that it still has a walkthrough to return to. Exactly how that list is shown, and how the interruption hands back to the walkthrough, is still open.
- At the end, the agent asks whether the visitor has any questions. If they do, the agent can show them the answer in the product rather than just speaking it.

There are two parts here: a guided walkthrough that knows what it wants to cover, and an interactive Q&A afterwards that can go where the user's question takes it. Handling a mid-tour interruption should not require throwing away the tour.

### Where it lives and what it looks like

For the demo, I think we should stick to a web app and render the actual product web app inside Saga. It should feel a bit like a browser inside a browser. I haven't decided how we do that cleanly yet, or how the same idea would work for a native app later.

Visually, I'm thinking of something like Google Meet where the AI is sharing its screen:

- The product screen is the main thing the visitor sees.
- There's a window or tile for the agent. There doesn't need to be a tile for the visitor.
- The visitor has mute/unmute and room for other controls. The rest of those controls aren't specified yet.

### Things to figure out

1. **Tool use and generative UI.** How do we make tool use feel integrated with the conversation and what the visitor sees, rather than like a bolted-on widget? Look at how products such as Clicky handle on-screen assistance and find examples of generative UI tied to live tool use. Clicky is a reference to investigate, not a requirement.
2. **Clicking and drawing.** How does the agent target real product elements, click the right one, and draw an arrow or shape that actually points where it says it does? Work out which actions come from the product and which overlays Saga draws itself.
3. **Embedding and hosting.** Does Saga live in a browser or in its own web app? How do we render an actual website in it? How would a native app work eventually? For now the web app inside a web app is the direction to explore, not a decision about iframes or any other implementation.
4. **Scope for tonight.** The repo-to-demo workflow is the fuller vision. We haven't settled how much repo analysis or generation must be live in the hackathon build versus what can be prepared around one real product beforehand. Likewise, we haven't picked the sample product or features yet.

### Opening rationale, set aside for now

I set this framing aside while working through the actual product, but the thought was: product teams need to ship demos, potentially to consumers and B2B buyers. Today they're often either sending someone the product and letting them find their own way, or using people on a go-to-market, product engineering, or marketing team to walk them through it. The point is to make that guided experience scalable. This isn't the final pitch.

---

## Submission Checklist (Deadline: 8:45 pm SGT)

- **Submission form URL:** _TBD_
- **Tracks entered:** OpenAI Realtime, ElevenLabs, Inworld
- **Live deployed URL (ChatGPT Sites public link, or Cloud Run fallback):** _TBD_
- **Demo video (link/file, max length, dual-audio verified):** _TBD_
- **GitHub repo (public check):** `https://github.com/andrewsoonqn/saga`
- **Confirmation receipt captured:** _[ ]_
