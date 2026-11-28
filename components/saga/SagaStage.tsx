"use client";

import { Check, ChevronDown, Mic, MicOff, PhoneOff, RotateCcw, ShieldCheck } from "lucide-react";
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
import { InboxRulesDemo } from "@/demos/feature-preview/product/InboxRulesDemo";
import { SagaRealtimeClient, type SagaVoiceProvider } from "@/lib/saga/realtime";
import { createTourController } from "@/lib/saga/tour";

type ScreenState = { screenId: string; title: string; targets: string[]; summary: string };
type ActionResult = { ok: boolean; screenId: string; detail: string };
type PendingConfirm = { message: string; expiresAt?: number; resolve: (approved: boolean) => void };
type SpotlightTarget = { targetId: string; label?: string };
type Provider = SagaVoiceProvider;
type Presence = "Ready" | "Listening" | "Speaking" | "Acting";
type LogEntry = ActionResult & { id: string; tool: string; at: number };
type Step = { title: string; state: "pending" | "active" | "done" };
type VoiceMode = "offline" | "muted" | "listening" | "speaking" | "acting" | "waiting";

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
  onAction?: (entry: ActionResult & { tool?: string }) => void;
};

const DemoBridge = InboxRulesDemo as unknown as ForwardRefExoticComponent<
  DemoBridgeProps & RefAttributes<DemoHandle>
>;

const stepTitles = [
  "Start in draft-only mode",
  "Turn on auto-draft replies",
  "Check the external email guardrail",
];

const providers: Array<{ id: Provider; label: string }> = [
  { id: "openai", label: "OpenAI" },
  { id: "elevenlabs", label: "ElevenLabs" },
  { id: "inworld", label: "Inworld" },
];

const voiceLabels: Record<VoiceMode, string> = {
  offline: "Not connected",
  muted: "Muted",
  listening: "Listening",
  speaking: "Speaking",
  acting: "Acting in Relay",
  waiting: "Waiting for approval",
};

const voiceTone: Record<VoiceMode, string> = {
  offline: "text-[#6B7276]",
  muted: "text-[#6B7276]",
  listening: "text-[#8FD3A8]",
  speaking: "text-[#F5F6F4]",
  acting: "text-[#9DB8EE]",
  waiting: "text-[#E7C46A]",
};

const tourSteps = [
  { id: "draft-mode", screenId: "rules", title: stepTitles[0], targetIds: ["publish-live-btn"] },
  { id: "auto-draft", screenId: "rules", title: stepTitles[1], targetIds: ["auto-draft-switch"] },
  { id: "external-guardrail", screenId: "preview", title: stepTitles[2], targetIds: ["preview-external-row"] },
];

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-[#9DB8EE] focus-visible:ring-offset-2 focus-visible:ring-offset-[#151719]";
const dockButton = `inline-flex h-10 items-center gap-2 rounded-full px-4 text-[14px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;
const chipClass = `rounded-full border border-[#393D40] px-3 py-1.5 text-left text-[12px] font-medium leading-4 text-[#D5D9DB] transition-colors hover:border-[#4A4F53] hover:bg-[#2A2E31] hover:text-[#F5F6F4] ${focusRing}`;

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

function wait(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

function timeAgo(at: number, now: number) {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 5) return "now";
  if (seconds < 60) return `${seconds}s ago`;
  return `${Math.round(seconds / 60)}m ago`;
}

function VoiceBars({ mode }: { mode: VoiceMode }) {
  return (
    <div
      className={`saga-bars flex size-12 shrink-0 items-center justify-center gap-[3px] rounded-[12px] bg-[#151719] ${voiceTone[mode]}`}
      data-mode={mode}
      aria-hidden="true"
    >
      <span />
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}

export function SagaStage({ slug }: { slug: string }) {
  const demoRef = useRef<DemoHandle | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const runningRef = useRef(false);
  const runIdRef = useRef(0);
  const connectingRef = useRef(false);
  const joinedRef = useRef(false);
  const pendingRef = useRef<PendingConfirm | null>(null);
  const speakingTimerRef = useRef<number | null>(null);
  const logIdRef = useRef(0);
  const realtimeRef = useRef<SagaRealtimeClient | null>(null);
  const tourRef = useRef<ReturnType<typeof createTourController> | null>(null);
  if (!realtimeRef.current) realtimeRef.current = new SagaRealtimeClient();
  if (!tourRef.current) tourRef.current = createTourController(tourSteps);
  const [spotlight, setSpotlight] = useState<SpotlightTarget | null>(null);
  const [pendingConfirm, setPendingConfirmState] = useState<PendingConfirm | null>(null);
  const [presence, setPresence] = useState<Presence>("Ready");
  const [provider, setProvider] = useState<Provider>("openai");
  const [joined, setJoinedState] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [detour, setDetour] = useState(false);
  const [steps, setSteps] = useState<Step[]>(makeSteps(0));
  const [log, setLog] = useState<LogEntry[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [text, setText] = useState("");
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [sessionNote, setSessionNote] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const setJoined = useCallback((value: boolean) => {
    joinedRef.current = value;
    setJoinedState(value);
  }, []);

  const setPendingConfirm = useCallback((pending: PendingConfirm | null) => {
    pendingRef.current = pending;
    setPendingConfirmState(pending);
  }, []);

  /** Resolves any open approval as declined and clears the banner. */
  const cancelApproval = useCallback(() => {
    const pending = pendingRef.current;
    pendingRef.current = null;
    setPendingConfirmState(null);
    pending?.resolve(false);
  }, []);

  const remember = useCallback((entry: Omit<LogEntry, "id" | "at">) => {
    const at = Date.now();
    setLog((current) => {
      const first = current[0];
      if (first && first.tool === entry.tool && first.detail === entry.detail && at - first.at < 900) return current;
      logIdRef.current += 1;
      return [{ ...entry, id: String(logIdRef.current), at }, ...current].slice(0, 8);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (speakingTimerRef.current) window.clearTimeout(speakingTimerRef.current);
      pendingRef.current?.resolve(false);
      realtimeRef.current?.disconnect();
    };
  }, []);

  // Tick for the approval countdown and relative log times.
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), pendingConfirm ? 1000 : 15000);
    return () => window.clearInterval(id);
  }, [pendingConfirm]);

  const syncTour = useCallback(() => {
    const state = tourRef.current?.getState();
    if (!state) return;
    setSteps(state.steps.map((step) => ({
      title: step.title,
      state: step.status === "completed" ? "done" : step.status === "active" ? "active" : "pending",
    })));
    setDetour(state.interrupted);
  }, []);

  const idlePresence = useCallback((): Presence => (joinedRef.current ? "Listening" : "Ready"), []);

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
      setPresence(idlePresence());
      return result;
    },
    [idlePresence, remember]
  );

  const isAutoDraftOn = () =>
    Boolean(viewportRef.current?.querySelector('[data-saga-target="auto-draft-switch"]')?.hasAttribute("data-checked"));

  const runWalkthrough = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    const runId = ++runIdRef.current;
    const alive = () => runIdRef.current === runId;
    tourRef.current?.reset(tourSteps);
    syncTour();
    try {
      await drive("navigate", "rules");
      if (!alive()) return;
      await drive("highlight", "publish-live-btn", "Rules stay private in draft mode");
      await wait(1100);
      if (!alive()) return;
      tourRef.current?.advance();
      syncTour();

      await drive("highlight", "auto-draft-switch", "Turning on auto-draft");
      await wait(450);
      if (!alive()) return;
      if (isAutoDraftOn()) {
        remember({ ok: true, screenId: "rules", detail: "Observed: Auto-draft replies was already on.", tool: "click" });
      } else {
        const toggled = await drive("click", "auto-draft-switch");
        if (!alive() || !toggled?.ok) return;
      }
      await wait(700);
      if (!alive()) return;
      tourRef.current?.advance();
      syncTour();

      await drive("navigate", "preview");
      if (!alive()) return;
      await drive("highlight", "preview-external-row", "External mail is held for approval");
      tourRef.current?.advance();
      syncTour();
    } finally {
      if (alive()) {
        runningRef.current = false;
        setPresence(idlePresence());
      }
    }
  }, [drive, idlePresence, remember, syncTour]);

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
        setSessionError("The voice session is not connected. Saga used the local quick test instead.");
      }
    }
    const lower = prompt.toLowerCase();
    if (lower.includes("publish")) void publishLive();
    else if (lower.includes("external")) void explainExternal();
    else void runWalkthrough();
  };

  const endSession = useCallback(() => {
    realtimeRef.current?.disconnect();
    cancelApproval();
    setJoined(false);
    setSessionNote(null);
    setPresence("Ready");
  }, [cancelApproval, setJoined]);

  const toggleSession = useCallback(async () => {
    if (connectingRef.current) return;
    if (joined) {
      endSession();
      setSessionError(null);
      return;
    }

    const bridge = demoRef.current;
    if (!bridge) return;
    setSessionError(null);
    setSessionNote(null);
    connectingRef.current = true;
    setConnecting(true);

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
            setSessionNote(detail ?? null);
          }
          if (status === "disconnected") {
            cancelApproval();
            setJoined(false);
            setPresence("Ready");
          }
          if (status === "error") {
            cancelApproval();
            setJoined(false);
            setPresence("Ready");
            setSessionError(detail ?? "The voice session could not start.");
          }
        },
        onTranscript: (event) => {
          if (event.role === "agent") {
            setPresence("Speaking");
            if (speakingTimerRef.current) window.clearTimeout(speakingTimerRef.current);
            speakingTimerRef.current = window.setTimeout(() => setPresence(idlePresence()), event.final ? 900 : 1600);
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
            setPresence(idlePresence());
          }
        },
      });
    } catch (error) {
      setJoined(false);
      setPresence("Ready");
      setSessionError(error instanceof Error ? error.message : "The voice session could not start.");
    } finally {
      connectingRef.current = false;
      setConnecting(false);
    }
  }, [cancelApproval, endSession, idlePresence, joined, provider, remember, setJoined, slug, syncTour]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    realtimeRef.current?.setMuted(next);
  };

  const answerApproval = (approved: boolean) => {
    const pending = pendingRef.current;
    pendingRef.current = null;
    setPendingConfirmState(null);
    pending?.resolve(approved);
  };

  const resetDemo = () => {
    runIdRef.current += 1;
    runningRef.current = false;
    endSession();
    setSessionError(null);
    tourRef.current?.reset(tourSteps);
    demoRef.current?.reset();
    setSpotlight(null);
    setDetour(false);
    setSteps(makeSteps(0));
    setLog([]);
    setHistoryOpen(false);
  };

  const voiceMode: VoiceMode = pendingConfirm
    ? "waiting"
    : joined && muted
      ? "muted"
      : presence === "Speaking"
        ? "speaking"
        : presence === "Acting"
          ? "acting"
          : joined
            ? "listening"
            : "offline";

  const latest = log[0];
  const history = log.slice(1);
  const secondsLeft = pendingConfirm?.expiresAt ? Math.max(0, Math.ceil((pendingConfirm.expiresAt - now) / 1000)) : null;
  const activeIndex = steps.findIndex((step) => step.state === "active");
  const providerLabel = providers.find((item) => item.id === provider)?.label ?? provider;

  return (
    <main className="relative min-h-screen bg-[#151719] text-[#F5F6F4] antialiased">
      <h1 className="sr-only">Saga live demo of Relay Inbox rules</h1>
      <div className="grid gap-5 p-6 pb-[108px] lg:h-screen lg:grid-cols-[minmax(0,72fr)_minmax(296px,28fr)]">
        {/* Product viewport */}
        <section
          aria-label="Relay product"
          className="relative flex min-h-[560px] flex-col overflow-hidden rounded-[14px] border border-[#393D40] bg-[#FCFCFA]"
        >
          <div className="flex h-9 shrink-0 items-center gap-2 border-b border-[#2C3033] bg-[#202326] px-3.5">
            <span className="grid size-[18px] place-items-center rounded-[5px] bg-[#F5F6F4] text-[11px] font-bold leading-none text-[#151719]">R</span>
            <span className="text-[13px] font-medium text-[#D5D9DB]">Relay</span>
            <span className="ml-auto text-[12px] text-[#7E858A]">Sample workspace</span>
          </div>

          <div ref={viewportRef} className="relative min-h-0 flex-1 overflow-hidden">
            <DemoBridge
              ref={demoRef}
              onPendingConfirmChange={setPendingConfirm}
              onHighlight={setSpotlight}
              onAction={(entry) => remember({ ...entry, tool: entry.tool ?? "click" })}
            />
            <SpotlightOverlay containerRef={viewportRef} target={spotlight} />

            {pendingConfirm ? (
              <div
                role="alertdialog"
                aria-labelledby="saga-approval-title"
                aria-describedby="saga-approval-body"
                className="saga-approval-in absolute left-1/2 top-4 z-50 w-[min(560px,calc(100%-32px))] -translate-x-1/2 overflow-hidden rounded-[12px] border border-[#3A3E41] bg-[#202326] text-[#F5F6F4] shadow-[0_12px_32px_rgba(0,0,0,0.28)]"
              >
                <div className="flex items-start gap-3 px-4 pb-3 pt-4">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#3A3220] text-[#E7C46A]">
                    <ShieldCheck className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p id="saga-approval-title" className="text-[14px] font-semibold leading-5">Saga needs your approval</p>
                    <p id="saga-approval-body" className="mt-0.5 text-[13px] leading-[18px] text-[#AAB0B3]">
                      {pendingConfirm.message} Nothing goes live until you approve.
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-[#2E3235] bg-[#1B1E20] px-4 py-2.5">
                  <span className="text-[12px] tabular-nums text-[#7E858A]">
                    {secondsLeft !== null ? `Declines automatically in ${secondsLeft}s` : "Waiting for your answer"}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => answerApproval(false)}
                      className={`h-8 rounded-[8px] px-3 text-[13px] font-medium text-[#D5D9DB] transition-colors hover:bg-[#2A2E31] ${focusRing}`}
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      autoFocus
                      onClick={() => answerApproval(true)}
                      className={`h-8 rounded-[8px] bg-[#F3EFE6] px-3 text-[13px] font-semibold text-[#151719] transition-colors hover:bg-white ${focusRing}`}
                    >
                      Approve and publish
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {/* Saga rail */}
        <aside aria-label="Saga" className="flex min-h-0 flex-col overflow-y-auto rounded-[14px] bg-[#202326] p-4">
          <div className="flex items-center gap-3">
            <VoiceBars mode={voiceMode} />
            <div className="min-w-0 flex-1">
              <p className="text-[16px] font-semibold leading-[22px]">Saga</p>
              <p className="text-[12px] leading-[17px] text-[#AAB0B3]">Product guide for Relay</p>
            </div>
            <span
              role="status"
              className={`inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-[#151719] px-2.5 text-[12px] font-medium ${voiceTone[voiceMode]}`}
            >
              <span className="size-1.5 rounded-full bg-current" />
              {voiceLabels[voiceMode]}
            </span>
          </div>

          {sessionError ? (
            <p className="mt-3 rounded-[8px] bg-[#3A2225] px-3 py-2 text-[12px] leading-[17px] text-[#F2B8BE]">{sessionError}</p>
          ) : sessionNote ? (
            <p className="mt-3 rounded-[8px] bg-[#151719] px-3 py-2 text-[12px] leading-[17px] text-[#AAB0B3]">{sessionNote}</p>
          ) : null}

          <div className="mt-6">
            <h2 className="text-[12px] font-medium leading-[17px] text-[#AAB0B3]">Walkthrough</h2>
            <ol className="mt-2">
              {steps.map((step, index) => (
                <li key={step.title}>
                  <div className="flex h-8 items-center gap-3 text-[14px] leading-5">
                    <span
                      className={`grid size-[18px] shrink-0 place-items-center rounded-full border text-[10px] font-semibold ${
                        step.state === "done"
                          ? "border-[#8FD3A8] bg-[#8FD3A8] text-[#151719]"
                          : step.state === "active"
                            ? "border-[#F5F6F4] text-[#F5F6F4]"
                            : "border-[#4A4F53] text-[#6B7276]"
                      }`}
                      aria-hidden="true"
                    >
                      {step.state === "done" ? <Check className="size-3" strokeWidth={3} /> : index + 1}
                    </span>
                    <span className={step.state === "pending" ? "text-[#7E858A]" : "text-[#F5F6F4]"}>
                      {step.title}
                      <span className="sr-only">{step.state === "done" ? ", done" : step.state === "active" ? ", current" : ""}</span>
                    </span>
                  </div>
                  {detour && index === activeIndex ? (
                    <div className="flex h-7 items-center gap-3 pl-[30px] text-[12px] text-[#9DB8EE]">
                      <span className="h-px w-3 bg-[#4A4F53]" aria-hidden="true" />
                      Answering question
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>

          <div className="mt-5 rounded-[10px] bg-[#151719] px-3 py-2.5" aria-live="polite">
            {latest ? (
              <>
                <div className="flex items-center gap-2 text-[12px] leading-[17px]">
                  <span className={`size-1.5 rounded-full ${latest.ok ? "bg-[#8FD3A8]" : "bg-[#F08A93]"}`} aria-hidden="true" />
                  <span className="font-medium text-[#D5D9DB]">{latest.ok ? "Observed" : "Did not happen"}</span>
                  <span className="font-mono text-[11px] text-[#6B7276]">{latest.tool}</span>
                  <span className="ml-auto text-[#6B7276]">{timeAgo(latest.at, now)}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-[12px] leading-[17px] text-[#AAB0B3]">{latest.detail.replace(/^Observed:\s*/, "")}</p>
                {history.length ? (
                  <button
                    type="button"
                    aria-expanded={historyOpen}
                    onClick={() => setHistoryOpen((open) => !open)}
                    className={`mt-1.5 inline-flex items-center gap-1 rounded text-[11px] font-medium text-[#7E858A] hover:text-[#D5D9DB] ${focusRing}`}
                  >
                    <ChevronDown className={`size-3 transition-transform ${historyOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                    {historyOpen ? "Hide history" : `History (${history.length})`}
                  </button>
                ) : null}
                {historyOpen && history.length ? (
                  <ul className="mt-1.5 flex flex-col gap-1 border-t border-[#2A2E31] pt-1.5">
                    {history.map((entry) => (
                      <li key={entry.id} className="flex items-start gap-2 text-[11px] leading-4 text-[#7E858A]">
                        <span className={`mt-[5px] size-1 shrink-0 rounded-full ${entry.ok ? "bg-[#8FD3A8]" : "bg-[#F08A93]"}`} aria-hidden="true" />
                        <span className="line-clamp-1">{entry.detail.replace(/^Observed:\s*/, "")}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </>
            ) : (
              <p className="text-[12px] leading-[17px] text-[#6B7276]">Saga reports what it sees change in Relay here.</p>
            )}
          </div>

          <div className="my-5 h-px bg-[#2E3235]" />

          <div role="radiogroup" aria-label="Voice provider" className="grid grid-cols-3 gap-0.5 rounded-[10px] bg-[#151719] p-0.5">
            {providers.map((item) => {
              const selected = provider === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={joined || connecting}
                  onClick={() => setProvider(item.id)}
                  className={`h-8 rounded-[8px] text-[12px] font-medium transition-colors disabled:cursor-not-allowed ${
                    selected ? "bg-[#33373B] text-[#F5F6F4]" : "text-[#AAB0B3] hover:text-[#F5F6F4] disabled:hover:text-[#AAB0B3]"
                  } ${focusRing}`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <form onSubmit={submitText} className="mt-4">
            <label htmlFor="quick-test" className="text-[12px] font-medium leading-[17px] text-[#AAB0B3]">
              {joined ? "Type to Saga" : "Try it without a mic"}
            </label>
            <input
              id="quick-test"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Ask about external emails"
              className="mt-2 h-[38px] w-full rounded-[8px] border border-[#393D40] bg-[#151719] px-3 text-[14px] text-[#F5F6F4] outline-none transition-colors placeholder:text-[#6B7276] focus:border-[#9DB8EE]"
            />
          </form>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={chipClass} onClick={() => void runWalkthrough()}>
              Run walkthrough
            </button>
            <button type="button" className={chipClass} onClick={() => void explainExternal()}>
              What happens to external emails?
            </button>
            <button type="button" className={chipClass} onClick={() => void publishLive()}>
              Publish Inbox rules
            </button>
          </div>
        </aside>
      </div>

      {/* Corner metadata, Meet style */}
      <div className="pointer-events-none fixed bottom-[30px] left-6 hidden items-center gap-3 text-[12px] text-[#AAB0B3] md:flex">
        <span className="font-medium text-[#F5F6F4]">Relay</span>
        <span className="h-3 w-px bg-[#393D40]" aria-hidden="true" />
        <span>Inbox rules</span>
      </div>
      <div className="pointer-events-none fixed bottom-[30px] right-6 hidden text-[12px] text-[#7E858A] md:block">
        Voice by {providerLabel}
      </div>

      {/* Control dock */}
      <nav
        aria-label="Call controls"
        className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-[26px] border border-[#393D40] bg-[#202326] p-1.5 shadow-[0_6px_20px_#0003]"
      >
        <button
          type="button"
          onClick={() => void toggleSession()}
          disabled={connecting}
          className={`${dockButton} ${joined ? "bg-[#33373B] text-[#F5F6F4] hover:bg-[#3D4246]" : "bg-[#F3EFE6] text-[#151719] hover:bg-white"}`}
        >
          {joined ? <PhoneOff className="size-4" aria-hidden="true" /> : null}
          {connecting ? "Joining" : joined ? "End demo" : "Join demo"}
        </button>
        <button
          type="button"
          onClick={toggleMute}
          aria-pressed={muted}
          className={`${dockButton} ${muted ? "bg-[#3A2225] text-[#F2B8BE] hover:bg-[#45282C]" : "text-[#F5F6F4] hover:bg-[#2A2E31]"}`}
        >
          {muted ? <MicOff className="size-4" aria-hidden="true" /> : <Mic className="size-4" aria-hidden="true" />}
          {muted ? "Unmute" : "Mute"}
        </button>
        <button type="button" onClick={resetDemo} className={`${dockButton} text-[#F5F6F4] hover:bg-[#2A2E31]`}>
          <RotateCcw className="size-4" aria-hidden="true" />
          Reset
        </button>
      </nav>
    </main>
  );
}
