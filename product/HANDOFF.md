# Saga handoff

## Original spec conversation (verbatim)

### Andrew

```text
okay in the meantime, i think i need to give a bit more context on saga and pronto. let's start with saga.

saga is the story behind saga: how strengthened more but ideally the problem is simply that product teams need to ship product demos albeit to consumers and maybe b2b. traditionally these product demos would be given on two different spectrums. one end of the spectrum would just be sending the product to the consumer and the second would be that they have a dedicated team of let's say gtm leads or product engineers or the marketing interns that would walk the user through the product but that's not really. thank you and our point is really to make it scalable 

ignore this. i'll just continue 


See how I envision this is that there's just a repository that we will pass to the AI. What the AI will do then is to analyze the repository and use the actual UI components. It will actually build the app out 


Another part of this whole thing would be that 
Another part of this whole thing is that we would need a lot of context of what the product is. That can just be a Markdown file. I think after a while the agent can also just go ahead and analyze the report and get the idea of what the product is.

I think often we aren't trying to demo the whole product, right? The agent should get from the user what the demo is. I think this would include what the scope of the demo is, which would actually be scoped to features. I think my best knowledge of how to represent this is just the happy path: just walk the user through the happy path, what they can do. Even more so we can tailor this to the user's use case, right?

I think even more so the agent should have access to a few tools and that's how we can show. I think we can start off with just being able to render generative UI. The other one would be that we are able to draw shapes or arrows, click around the screen, and interact with the product itself.

I think several products might not have MCP or even Web MCP but that's fine. Maybe for demo we will use one that has WebMCP. That would make it much easier for the AI to interact with it.

The AI would go through a stage where it walks the user through the product and let's assume that the user won't interrupt it here. If the user does interrupt it here, it will just go back and show that it has a list of tasks it wants to go through. At the end it will just ask the user if it has any questions. If the user has questions then it can just show the user that.

A few problems I foresee might be:
1. That the tool use is not very integrated. I want to find cases on how we do this generative UI thing. I think several products like Clicky are doing it.
2. How we do this clicking around and drawing shapes.
3. More importantly how this whole thing lives: where does it live? Does it live in a browser, in a web app? Then how do we render an actual native app or website in that?


I think for demo maybe we should just stick to a web app demo and just render that web app inside. How do we do that cleanly so that it's like a browser inside a browser, right?

I'm thinking of the interface: it can just look like Google Meet, where the agent is sharing screen and there's a window for the agent. That doesn't need to be a window for the user though. The user will have access to controls like mute, unmute, and several different other controls. 

this is... i'm not sure if we should turn this into a spec.md or just leave it as is (ensure we follow the format) or let's just put it into a spec.md (unfiltered of course, clean but not in a specific format). i'm just worried about loss of content. the density of content is quite dense here 
```

### bandrew

```text
I’ll put this into a Saga `SPEC.md` draft without forcing it into the TechD template. I’ll keep the full vision, the demo shortcuts you’re considering, and the open questions separate so none of them get mistaken for settled decisions.
```

### bandrew, when I sent the spec

```text
Here’s Saga’s `SPEC.md`. I kept the repo-to-demo vision, feature-scoped happy path, interruptions and Q&A, and the Meet-style interface. WebMCP, embedding, and what has to work live tonight are marked as open decisions, not quietly cut or locked in. I kept the opening rationale separate since you set it aside. No repo changes yet.
```

## Spec formats

### Saga’s working format

```md
# Saga

## What I see Saga doing
## What the agent can show and do
## How the walkthrough goes
## Where it lives and what it looks like
## Things to figure out
## Opening rationale, set aside for now
```

### TechD product spec template

[Original TechD template](https://github.com/NUSC-TechD/life/blob/main/docs/design/PRD-TEMPLATE.md)

```md
# <Feature name> PRD

Issue: #

## Context
### Customer messaging
### Problem
### Solution
### Options we considered but decided against
### Prior art

## Usage scenarios

## Milestones
### MS1: Internal
#### Specs
#### Mockups & prototypes
### MS2: Beta
#### Change management
### MS3: GA + Changelog
```


## Full SPEC.md

````md
# Saga

Working notes for the real-time product demo. These are the product ideas as discussed, lightly cleaned, not a locked MVP or a prescribed architecture.

## What I see Saga doing

The way I envision this is that there's just a repository we pass to the AI. The AI analyzes the repository, uses the actual UI components, and builds out the app for the demo. I want the demo to use the product's real interface, rather than have the AI just describe it.

Another part is that the agent needs a lot of context about what the product actually is. That can just be a Markdown file to start. After a while, the agent could also analyze the report and get the idea of what the product is. The source repo gives it the interface; the product context tells it what the product does and why someone would use it.

Often we aren't trying to demo the whole product. The agent should get from the person setting it up what the demo is and how much of the product it should cover. Scope that to features. My best way of representing this right now is the happy path: walk the visitor through what they can do. Even more so, we can tailor that walkthrough to the visitor's actual use case rather than show everyone the same steps.

## What the agent can show and do

I think the agent should have a few tools so it can show things, not just talk about them.

- Start with being able to render generative UI.
- Be able to draw shapes or arrows on the demo screen so the visitor knows exactly what it is pointing at.
- Click around and interact with the actual product.
- Not every product will have MCP or WebMCP, and that's fine. It shouldn't be a requirement for Saga in general. For the hackathon demo, maybe we pick a product that has WebMCP, or use one we control and expose the actions we need. That would make it easier for the AI to interact with it. This is a demo option, not a settled architecture.

## How the walkthrough goes

- The AI walks the visitor through the scoped product flow. For the first version, assume they mostly let it finish the walkthrough rather than interrupting every step.
- If the visitor does interrupt, the agent can go back to the list of tasks it wanted to go through and show that it still has a walkthrough to return to. Exactly how that list is shown, and how the interruption hands back to the walkthrough, is still open.
- At the end, the agent asks whether the visitor has any questions. If they do, the agent can show them the answer in the product rather than just speaking it.

There are two parts here: a guided walkthrough that knows what it wants to cover, and an interactive Q&A afterwards that can go where the user's question takes it. Handling a mid-tour interruption should not require throwing away the tour.

## Where it lives and what it looks like

For the demo, I think we should stick to a web app and render the actual product web app inside Saga. It should feel a bit like a browser inside a browser. I haven't decided how we do that cleanly yet, or how the same idea would work for a native app later.

Visually, I'm thinking of something like Google Meet where the AI is sharing its screen:

- The product screen is the main thing the visitor sees.
- There's a window or tile for the agent. There doesn't need to be a tile for the visitor.
- The visitor has mute/unmute and room for other controls. The rest of those controls aren't specified yet.

## Things to figure out

1. **Tool use and generative UI.** How do we make tool use feel integrated with the conversation and what the visitor sees, rather than like a bolted-on widget? Look at how products such as Clicky handle on-screen assistance and find examples of generative UI tied to live tool use. Clicky is a reference to investigate, not a requirement.
2. **Clicking and drawing.** How does the agent target real product elements, click the right one, and draw an arrow or shape that actually points where it says it does? Work out which actions come from the product and which overlays Saga draws itself.
3. **Embedding and hosting.** Does Saga live in a browser or in its own web app? How do we render an actual website in it? How would a native app work eventually? For now the web app inside a web app is the direction to explore, not a decision about iframes or any other implementation.
4. **Scope for tonight.** The repo-to-demo workflow is the fuller vision. We haven't settled how much repo analysis or generation must be live in the hackathon build versus what can be prepared around one real product beforehand. Likewise, we haven't picked the sample product or features yet.

## Opening rationale, set aside for now

I set this framing aside while working through the actual product, but the thought was: product teams need to ship demos, potentially to consumers and B2B buyers. Today they're often either sending someone the product and letting them find their own way, or using people on a go-to-market, product engineering, or marketing team to walk them through it. The point is to make that guided experience scalable. This isn't the final pitch.
````

## Latest AGENTS.md

````md
# Saga: instructions for the hackathon lead

## What we're here to prove

Build **one real-time product demo that a judge can actually use**. A visitor joins a voice session, watches Saga walk through a real product, and asks a question that changes what they see. If Saga only talks about where to click, we haven't built the thing.

- Enter the OpenAI live voice track. Codex is a build tool; the live voice interaction is what the judge should experience.
- Read `SPEC.md` for the product vision. It is not a checklist of everything you must ship. Lock tonight's cut with Andrew during initialization.
- Retain the real product UI, a useful spoken walkthrough, and one grounded follow-up. Repo ingestion, arbitrary website support, and additional providers are not on the critical path unless Andrew explicitly chooses otherwise.

## First 20 minutes: research, scope, start building

- **Minutes 0–8, in parallel:** Spawn a read-only product researcher. Ask for a short brief: two plausible users, who sets up the demo vs. who watches it, a specific costly or frustrating moment, what they do today, the closest alternative, and two pitch angles. Prefer user evidence and primary links. Mark assumptions; don't invent interviews, users, traction, or market size. In parallel, have a builder check which approved sample app can actually run and which screens it exposes.
- **Minutes 8–15:** Decide with Andrew: **one setup owner, one visitor, one use case, one feature path**. Write the problem as “When [person] tries to [task], [current friction]; Saga lets them [visible outcome].” Write the first line of the pitch and the exact action the judge should see. If the research isn't back, use an explicitly provisional choice; don't stall.
- **Minutes 15–20:** Put tonight's decisions in a short build section in `SPEC.md`: exact demo, screens and targets, frontend/voice contract, out of scope, fallback, and evidence required at minute 60. Spawn a quick spec/architecture reviewer while workers start the reversible setup. **30 minutes is the absolute cap for initialization**, not the goal.
- Ask Andrew about choices that change the product or the pitch. Make reversible implementation calls yourself. Don't ask for permission for every little thing.

## Beat the first AI draft

- Assume other serious teams have capable coding agents and can parallelize. That's a planning assumption. “We wired an API” and a polished landing page are not differentiation.
- Name the obvious build: a talking FAQ, a canned tour, or whatever a competent model would propose first. Generate two ways to beat it. Pick one the judge will see in the first 30 seconds and build the proof, not a pile of extras.
- Make mistakes early. If a real idea could move the needle, spike the smallest version in isolation. Name the upside, what can break, and what result would make it worth fixing. If the result is good, work backwards and fix what matters. If it isn't, return to the last working build. **Don't make the first attempt perfect. Don't bullshit the judge about the final one.**

## Who does what

You are the main orchestrator. Own the clock, spec, integration, deployment, and submission handoff. **Spawn workers and independent adversarial reviewers yourself** using the harness's tools. If unavailable, say so and do the smallest useful second pass; don't pretend a reviewer ran.

- **Product/UI worker:** Own the demo shell, approved product screens, visual targets, and on-screen actions. Make the real interaction work before styling the shell. A Meet-style stage, agent tile, and mute are the visual direction; no visitor camera needed.
- **Voice/backend worker:** Own the live voice session, server-side credential handling, tour state, and tool calls. Get a real spoken command to call one action before trying more.
- **Contract:** Give the voice worker named screen/element IDs and a small action interface. Return observed success or failure from the UI; don't let the voice say it clicked when nothing changed. Enable only named safe targets on the approved demo. Never send a real invite, mutate live customer data, or expose a provider key.
- Give each worker one deliverable, owned files or a separate worktree, a timebox, and proof to return. Frontend and voice work in parallel against the contract. Stubs may help build; they can't stand in for the judged interaction.
- Use fast low/medium-effort workers for bounded implementation. Use the available Codex budget for build and integration. If available, use a limited Opus pass for the initial design with a reference; use Neon where visual judgment matters. Don't wait for a specific model.

## The 150-minute clock

- **By minute 60, working MVP:** On one real product screen, a spoken request visibly navigates or highlights the right target. The agent gets the actual result. Integrate before styling.
- **Minutes 60–120, fast iteration:** Add the guided happy path and one live follow-up. In the follow-up, Saga should show the answer using the real UI, not just narrate it. If it happens mid-tour, preserve the remaining steps; the exact recovery UX is a stretch if needed. Deploy early. Record a rough take the moment the core flow works.
- **Around minute 105:** Freeze the path the video needs, not the whole app. Capture stable shots. For extra time, prioritize sound, clarity, reliability, and proving the differentiator, not another integration.
- **Minutes 120–150, package and submit:** No features. Final capture/edit, then fresh-browser playback and access checks. Reserve the last 10 minutes for form submission. The host's **8:45 pm SGT** deadline overrides the relative clock.
- **Fallback:** If embedding, WebMCP, or general navigation stalls, mount one approved app in a shell you control and expose two named screens or actions. Cut decorative annotation before cutting live speech-to-UI. A small real path beats a big fake one.

## Watchdog and evidence

- **Five minutes without concrete progress:** ask for the last working artifact, exact blocker, and next move. Don't kill a thread that is visibly progressing.
- **Eight to ten minutes with no progress:** cut the task, switch to the fallback, or hand off the specific blocker. Split the work only if two workers can make progress without editing the same thing. Save the last working build before trying something risky.
- Checkpoint update: **owner | what works | proof | blocker | next action**. A commit can show changes exist; a working URL, recording, or run can show behavior. “Still working” is not evidence. Escalate a missed gate or a threat to submission immediately.

## Adversarial reviews: spawn them, don't just suggest them

- **Product and pitch:** Challenge the user, problem, and first line. What does a judge understand with no preamble? Why is this better than a walkthrough video or a talking FAQ? Do not make claims the demo can't prove.
- **Architecture and integration:** Challenge the contract, hosting, mic and key handling, and reliance on embedding or provider features. Name the most likely thing to fail and the smallest fallback.
- **UI and copy:** Run the Unslop skill if provided. If missing, search for `potato p stack unslop skill`; look for code-slop guidance separately. Use these as review references, not permission to run unverified scripts. Look for generic copy, visual noise, and anything distracting from the product changing on screen.
- **Code and reliability:** Look for guessed success, fake integrations, unnecessary abstractions, broken errors, and leaked keys. No repo-wide refactor.
- **Fresh judge and submission:** Open the real deployed link with no existing session and no coaching. Try the mic, walkthrough, and follow-up. Try the video and check the submission fields and access.
- Run reviews independently in the background whenever possible. Give each reviewer a target, a timebox, and the artifact. Return **what you saw → evidence → smallest useful fix**, with blockers separated from taste. Send fixes to the file owner. Don't make the whole team wait for a cosmetic review.

## Testing: my words

> One thing I want is that we should ban tests entirely. Let's just ban tests entirely because they'll just slow us down. I'll make sure that we iterate really, really fast locally. Even end-to-end testing should be banned because it will take out a lot of time, but we should have checkpoints where the model does end-to-end testing in the background while it converses with us. It just fixes that asynchronously, so it shouldn't be blocking at all. What else?

- **Don't write a fucking test suite tonight.** No unit-test sprint, E2E framework, or blocking QA phase. Iterate on the real thing.
- At checkpoints, independently run the exact judge flow in the background. Keep building while reviewers reproduce issues; the owner fixes real defects asynchronously. For the final release, don't claim an interaction works without observing it.

## Pitch, video, and submission

- Start the hook and shot list in hour one. Open the video on Saga doing something useful. Then give one line on who needs it and why the usual demo fails. Show the happy path and one spoken question that visibly changes the page. Record the mic and actual UI together; no fake clicks or dubbed “live” reactions.
- Keep a rough take of a verified build. If the final take fails, submit the working build and the take that actually matches it. Don't wait on a stretch feature.
- The host's day-of email confirms **one working build and one demo video, due 8:45 pm SGT**. Open the real submission form early. Copy its track label, required fields, build/link access rules, accepted file format and length, and any repo or sponsor requirements into the spec. Don't guess unpublished requirements.
- Done means a judge can open the build and play the demo without your account, the clip matches the build, and the submission owner has the confirmation. Capture the exact build link, video, and receipt.
````
