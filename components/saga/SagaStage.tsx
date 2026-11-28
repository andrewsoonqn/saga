"use client";

import { CheckCircle2, Circle, Mic, MicOff, RotateCcw } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ForwardRefExoticComponent,
  type RefAttributes,
} from "react";

import { SpotlightOverlay } from "@/components/saga/SpotlightOverlay";
import { Button } from "@/components/ui/button";
import { InboxRulesDemo } from "@/demos/feature-preview/product/InboxRulesDemo";
import { SagaRealtimeClient, type SagaVoiceProvider } from "@/lib/saga/realtime";
import { createTourController } from "@/lib/saga/tour";

type ScreenState = { screenId: string; title: string; targets: string[]; summary: string };
type ActionResult = { ok: boolean; screenId: string; detail: string };
type PendingConfirm = { message: string; resolve: (approved: boolean) => void };
type SpotlightTarget = { targetId: string; label?: string };
type Provider = SagaVoiceProvider;
type Presence = "Ready" | "Listening" | "Speaking" | "Acting" | "Waiting for approval";
type LogEntry = ActionResult & { id: string; tool: string; at: number };
type Step = { title: string; state: "pending" | "active" | "done" };

type DemoHandle = {
  get_screen_state(): ScreenState;
  navigate(screenId: string): ActionResult | Promise<ActionResult>;
  highlight(targetId: string, label?: string): ActionResult | Promise<ActionResult>;
  click(targetId: string): ActionResult | Promise<ActionResult>;
  clickAsync?(targetId: string): Promise<ActionResult>;
  reset(): void;
};

type DemoBridgeProps = {
  onPendingConfirmChange?: (pending: PendingConfirm | null) => void;
  onHighlight?: (target: SpotlightTarget | null) => void;
  onHighlightChange?: (target: SpotlightTarget | null) => void;
  onApprovalChange?: (waiting: boolean) => void;
  onAction?: (entry: Omit<LogEntry, "tool"> & { tool?: string }) => void;
};

const DemoBridge = InboxRulesDemo as unknown as ForwardRefExoticComponent<
  DemoBridgeProps & RefAttributes<DemoHandle>
>;

const stepTitles = [
  "Start in draft-only mode",
  "Enable auto-draft replies",
  "Verify external email guardrail",
];

const providers: Array<{ id: Provider; label: string }> = [
  { id: "openai", label: "OpenAI" },
  { id: "elevenlabs", label: "ElevenLabs" },
  { id: "inworld", label: "Inworld" },
];

function isActionResult(value: unknown): value is ActionResult {
  return Boolean(
    value &&
      typeof value === "object" &&
      typeof (value as ActionResult).ok === "boolean" &&
      typeof (value as ActionResult).screenId === "string" &&
      typeof (value as ActionResult).detail === "string"
  );
}

function makeSteps(doneCount: number): Step[] {
  return stepTitles.map((title, index) => ({
    title,
    state: index < doneCount ? "done" : index === doneCount && doneCount < stepTitles.length ? "active" : "pending",
  }));
}

const tourSteps = [
  { id: "draft-mode", screenId: "rules", title: stepTitles[0], targetIds: ["publish-live-btn"] },
  { id: "auto-draft", screenId: "rules", title: stepTitles[1], targetIds: ["auto-draft-switch"] },
  { id: "external-guardrail", screenId: "preview", title: stepTitles[2], targetIds: ["preview-external-row"] },
];

export function SagaStage({ slug }: { slug: string }) {
  const demoRef = useRef<DemoHandle | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const runningRef = useRef(false);
  const connectingRef = useRef(false);
  const speakingTimerRef = useRef<number | null>(null);
  const logIdRef = useRef(0);
  const realtimeRef = useRef<SagaRealtimeClient | null>(null);
  const tourRef = useRef<ReturnType<typeof createTourController> | null>(null);
  if (!realtimeRef.current) realtimeRef.current = new SagaRealtimeClient();
  if (!tourRef.current) tourRef.current = createTourController(tourSteps);
  const [spotlight, setSpotlight] = useState<SpotlightTarget | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [approvalWaiting, setApprovalWaiting] = useState(false);
  const [presence, setPresence] = useState<Presence>("Ready");
  const [provider, setProvider] = useState<Provider>("openai");
  const [joined, setJoined] = useState(false);
  const [muted, setMuted] = useState(false);
  const [detour, setDetour] = useState(false);
  const [steps, setSteps] = useState<Step[]>(makeSteps(0));
  const [log, setLog] = useState<LogEntry[]>([]);
  const [text, setText] = useState("");
  const [sessionError, setSessionError] = useState<string | null>(null);

  const remember = useCallback((entry: Omit<LogEntry, "id" | "at">) => {
    const at = Date.now();
    setLog((current) => {
      const first = current[0];
      if (first && first.tool === entry.tool && first.detail === entry.detail && at - first.at < 900) return current;
      logIdRef.current += 1;
      return [{ ...entry, id: String(logIdRef.current), at }, ...current].slice(0, 4);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (speakingTimerRef.current) window.clearTimeout(speakingTimerRef.current);
      realtimeRef.current?.disconnect();
    };
  }, []);

  const syncTour = useCallback(() => {
    const state = tourRef.current?.getState();
    if (!state) return;
    setSteps(state.steps.map((step) => ({
      title: step.title,
      state: step.status === "completed" ? "done" : step.status === "active" ? "active" : "pending",
    })));
    setDetour(state.interrupted);
  }, []);

  const restorePresence = useCallback(() => {
    setPresence(approvalWaiting || pendingConfirm ? "Waiting for approval" : joined ? "Listening" : "Ready");
  }, [approvalWaiting, joined, pendingConfirm]);

  const drive = useCallback(
    async (tool: "navigate" | "highlight" | "click", targetId: string, label?: string) => {
      const demo = demoRef.current;
      if (!demo) return null;
      setPresence("Acting");
      let result: ActionResult;
      if (tool === "navigate") result = await demo.navigate(targetId);
      else if (tool === "highlight") result = await demo.highlight(targetId, label);
      else {
        const click = demo.clickAsync ?? demo.click;
        result = await click.call(demo, targetId);
      }
      remember({ ...result, tool });
      setPresence(approvalWaiting ? "Waiting for approval" : joined ? "Listening" : "Ready");
      return result;
    },
    [approvalWaiting, joined, remember]
  );

  const runWalkthrough = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    tourRef.current?.reset(tourSteps);
    syncTour();
    try {
      await drive("navigate", "rules");
      await drive("highlight", "publish-live-btn", "Rules stay private in draft mode");
      tourRef.current?.advance();
      syncTour();
      await drive("click", "auto-draft-switch");
      tourRef.current?.advance();
      syncTour();
      await drive("navigate", "preview");
      await drive("highlight", "preview-external-row", "External mail is held for approval");
      tourRef.current?.advance();
      syncTour();
    } finally {
      runningRef.current = false;
      restorePresence();
    }
  }, [drive, restorePresence, syncTour]);

  const explainExternal = useCallback(async () => {
    tourRef.current?.startDetour("Visitor asked about external emails");
    syncTour();
    await drive("navigate", "preview");
    await drive("highlight", "preview-external-row", "External email is held here");
  }, [drive, syncTour]);

  const publishLive = useCallback(async () => {
    await drive("navigate", "rules");
    await drive("highlight", "publish-live-btn", "Publishing needs your approval");
    await drive("click", "publish-live-btn");
  }, [drive]);

  const submitText = (event: FormEvent) => {
    event.preventDefault();
    const prompt = text.trim();
    if (!prompt) return;
    setText("");
    if (joined) {
      try {
        realtimeRef.current?.sendTextMessage(prompt);
        return;
      } catch {
        setSessionError("The voice session is not connected. Used the local quick-test path instead.");
      }
    }
    const lower = prompt.toLowerCase();
    if (lower.includes("publish")) void publishLive();
    else if (lower.includes("external")) void explainExternal();
    else void runWalkthrough();
  };

  const toggleSession = useCallback(async () => {
    if (connectingRef.current) return;
    if (joined) {
      realtimeRef.current?.disconnect();
      setJoined(false);
      setSessionError(null);
      setPresence("Ready");
      return;
    }

    const bridge = demoRef.current;
    if (!bridge) return;
    setSessionError(null);
    connectingRef.current = true;

    try {
      await realtimeRef.current?.connect({
        provider,
        demoSlug: slug,
        bridge,
        tourController: tourRef.current,
        onStatus: (status, detail) => {
          if (status === "connected") {
            setJoined(true);
            setPresence("Listening");
          }
          if (status === "disconnected") {
            setJoined(false);
            setPresence("Ready");
          }
          if (status === "error") {
            setJoined(false);
            setPresence("Ready");
            setSessionError(detail ?? "The voice session could not start.");
          }
        },
        onTranscript: (event) => {
          if (event.role === "agent" && event.final) {
            setPresence("Speaking");
            if (speakingTimerRef.current) window.clearTimeout(speakingTimerRef.current);
            speakingTimerRef.current = window.setTimeout(() => setPresence("Listening"), 1200);
          }
          if (event.role === "user" && event.final) setPresence("Listening");
        },
        onToolEvent: (event) => {
          if (event.status === "started") setPresence("Acting");
          if (event.result && isActionResult(event.result)) {
            remember({ ...event.result, tool: event.name });
          }
          if (event.status !== "started") {
            syncTour();
            setPresence(approvalWaiting || pendingConfirm ? "Waiting for approval" : "Listening");
          }
        },
      });
    } catch (error) {
      setJoined(false);
      setPresence("Ready");
      setSessionError(error instanceof Error ? error.message : "The voice session could not start.");
    } finally {
      connectingRef.current = false;
    }
  }, [approvalWaiting, joined, pendingConfirm, provider, remember, slug, syncTour]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    realtimeRef.current?.setMuted(next);
  };

  const answerApproval = (approved: boolean) => {
    pendingConfirm?.resolve(approved);
    setPendingConfirm(null);
    setApprovalWaiting(false);
    setPresence(joined ? "Listening" : "Ready");
  };

  const resetDemo = () => {
    realtimeRef.current?.disconnect();
    setJoined(false);
    setSessionError(null);
    tourRef.current?.reset(tourSteps);
    demoRef.current?.reset();
    setSpotlight(null);
    setPendingConfirm(null);
    setApprovalWaiting(false);
    setDetour(false);
    setSteps(makeSteps(0));
    setPresence("Ready");
  };

  const presenceColor =
    presence === "Waiting for approval"
      ? "bg-amber-400"
      : presence === "Acting" || presence === "Speaking"
        ? "bg-cyan-300"
        : presence === "Listening"
          ? "bg-emerald-400"
          : "bg-neutral-500";

  return (
    <main className="flex min-h-screen flex-col bg-neutral-950 text-white">
      <div className="grid flex-1 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:p-5">
        <section className="flex min-h-[42rem] flex-col overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900 shadow-2xl">
          <div className="flex items-center gap-3 border-b border-neutral-800 px-4 py-3">
            <div className="flex gap-1.5">
              <span className="size-3 rounded-full bg-red-500" />
              <span className="size-3 rounded-full bg-yellow-400" />
              <span className="size-3 rounded-full bg-green-500" />
            </div>
            <div className="min-w-0 flex-1 rounded-lg bg-neutral-950 px-3 py-1.5 text-center text-xs text-neutral-400">
              app.relay.demo/settings/rules
            </div>
          </div>

          {pendingConfirm ? (
            <div className="border-b border-amber-300 bg-amber-300 px-4 py-3 text-neutral-950">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm font-semibold">Saga asks permission: {pendingConfirm.message}</p>
                <div className="flex shrink-0 gap-2">
                  <Button type="button" size="sm" onClick={() => answerApproval(true)}>Approve</Button>
                  <Button type="button" size="sm" variant="outline" className="border-neutral-950/30" onClick={() => answerApproval(false)}>Cancel</Button>
                </div>
              </div>
            </div>
          ) : approvalWaiting ? (
            <div className="border-b border-amber-400/40 bg-amber-400/10 px-4 py-2 text-sm font-medium text-amber-200">
              Approval needed. Use the prompt inside the product.
            </div>
          ) : null}

          <div ref={viewportRef} className="relative min-h-0 flex-1 overflow-hidden bg-white">
            <DemoBridge
              ref={demoRef}
              onPendingConfirmChange={setPendingConfirm}
              onHighlight={setSpotlight}
              onHighlightChange={setSpotlight}
              onApprovalChange={(waiting) => {
                setApprovalWaiting(waiting);
                if (waiting) setPresence("Waiting for approval");
              }}
              onAction={(entry) => remember({ ...entry, tool: entry.tool ?? "click" })}
            />
            <SpotlightOverlay containerRef={viewportRef} target={spotlight} />
          </div>
        </section>

        <aside className="flex min-h-[42rem] flex-col gap-4">
          <section className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Saga</p>
                <h1 className="mt-1 text-lg font-semibold">Live product guide</h1>
              </div>
              <div className="flex items-center gap-2 rounded-full bg-neutral-950 px-3 py-1.5 text-xs font-medium">
                <span className={`size-2 rounded-full ${presenceColor}`} />
                {presence}
              </div>
            </div>

            {sessionError ? <p className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-300">{sessionError}</p> : null}

            <div className="mt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Observed action log</p>
              <div className="mt-2 flex min-h-28 flex-col gap-2">
                {log.length ? (
                  log.map((entry) => (
                    <div key={entry.id} className="rounded-lg bg-neutral-950 px-3 py-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-neutral-300">{entry.tool}</span>
                        <span className={entry.ok ? "text-emerald-400" : "text-red-400"}>{entry.ok ? "ok" : "failed"}</span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-neutral-400">{entry.detail}</p>
                    </div>
                  ))
                ) : (
                  <p className="rounded-lg bg-neutral-950 px-3 py-4 text-sm text-neutral-500">No product actions yet.</p>
                )}
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">Walkthrough</h2>
              {detour ? (
                <span className="rounded-full bg-cyan-400/10 px-2.5 py-1 text-xs font-semibold text-cyan-300">
                  Detour. Remaining steps preserved
                </span>
              ) : null}
            </div>
            <ol className="mt-3 flex flex-col gap-2.5">
              {steps.map((step) => (
                <li key={step.title} className="flex items-center gap-2.5 text-sm">
                  {step.state === "done" ? (
                    <CheckCircle2 className="size-4 text-emerald-400" />
                  ) : step.state === "active" ? (
                    <Circle className="size-4 fill-cyan-300/20 text-cyan-300" />
                  ) : (
                    <Circle className="size-4 text-neutral-600" />
                  )}
                  <span className={step.state === "pending" ? "text-neutral-500" : "text-neutral-100"}>{step.title}</span>
                </li>
              ))}
            </ol>
          </section>

          <section className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
            <h2 className="text-sm font-semibold">Voice provider</h2>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {providers.map((item) => (
                <Button
                  key={item.id}
                  type="button"
                  size="xs"
                  variant={provider === item.id ? "default" : "outline"}
                  className={provider === item.id ? "" : "border-neutral-700 bg-neutral-950 text-neutral-300"}
                  disabled={joined}
                  onClick={() => setProvider(item.id)}
                >
                  {item.label}
                </Button>
              ))}
            </div>

            <form onSubmit={submitText} className="mt-4">
              <label htmlFor="quick-test" className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                Quick test without a mic
              </label>
              <input
                id="quick-test"
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder="Ask about external emails"
                className="mt-2 h-9 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 text-sm text-white outline-none placeholder:text-neutral-600 focus:border-cyan-300"
              />
            </form>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" size="xs" variant="outline" className="border-neutral-700 bg-neutral-950 text-neutral-200" onClick={() => void runWalkthrough()}>
                Run walkthrough
              </Button>
              <Button type="button" size="xs" variant="outline" className="border-neutral-700 bg-neutral-950 text-neutral-200" onClick={() => void explainExternal()}>
                What happens to external emails?
              </Button>
              <Button type="button" size="xs" variant="outline" className="border-neutral-700 bg-neutral-950 text-neutral-200" onClick={() => void publishLive()}>
                Publish this rule live
              </Button>
            </div>
          </section>
        </aside>
      </div>

      <footer className="flex items-center justify-center gap-3 border-t border-neutral-800 bg-neutral-950 px-4 py-4">
        <Button
          type="button"
          variant={joined ? "destructive" : "default"}
          onClick={() => void toggleSession()}
        >
          {joined ? "End demo" : "Join demo"}
        </Button>
        <Button type="button" variant="outline" className="border-neutral-700 bg-neutral-900 text-white" onClick={toggleMute}>
          {muted ? <MicOff data-icon="inline-start" /> : <Mic data-icon="inline-start" />}
          {muted ? "Unmute" : "Mute"}
        </Button>
        <Button type="button" variant="outline" className="border-neutral-700 bg-neutral-900 text-white" onClick={resetDemo}>
          <RotateCcw data-icon="inline-start" />
          Reset
        </Button>
      </footer>
    </main>
  );
}
