"use client";

import { ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronDown, Copy, Mic, MicOff, PhoneOff, RotateCcw } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ForwardRefExoticComponent,
  type RefAttributes,
} from "react";
import { flushSync } from "react-dom";

import Avatar from "boring-avatars";
import { HexWaveform } from "@/components/saga/HexWaveform";
import { ProviderLogo } from "@/components/saga/ProviderLogo";
import { SpotlightOverlay } from "@/components/saga/SpotlightOverlay";
import { InboxRulesDemo } from "@/demos/feature-preview/product/InboxRulesDemo";
import { SagaRealtimeClient, type SagaVoiceProvider } from "@/lib/saga/realtime";
import { createTourController } from "@/lib/saga/tour";

type ScreenState = { screenId: string; title: string; targets: string[]; autoDraftOn: boolean; summary: string };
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
  { id: "openai", label: "ChatGPT / OpenAI" },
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

const entryCard = "rounded-2xl border border-[#393D40] bg-[#202326] p-6 shadow-[0_24px_72px_#0004] sm:p-8";
const entryButton = `inline-flex min-h-11 items-center justify-center rounded-lg bg-[#F3EFE6] px-5 text-sm font-semibold text-[#151719] transition-colors hover:bg-white ${focusRing}`;
const entryPill = "inline-flex min-h-9 cursor-pointer items-center rounded-full border border-[#4A4F53] px-3 text-sm text-[#D5D9DB] transition-colors hover:bg-[#2A2E31] peer-checked:border-[#9DB8EE] peer-checked:bg-[#344058] peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-[#9DB8EE]";
const setupRoles = ["Full-stack engineer", "Product marketer", "Founder"];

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

function VoiceOrb({ mode, audioLevel }: { mode: VoiceMode; audioLevel: number }) {
  return (
    <div
      className="flex size-12 shrink-0 items-center justify-center rounded-[12px] bg-[#151719]"
      aria-hidden="true"
    >
      <div
        className="saga-orb size-9 rounded-full"
        data-mode={mode}
        style={{
          animation: mode === "speaking" ? "none" : undefined,
          transform: `scale(${1 + audioLevel * 0.16})`,
        }}
      />
    </div>
  );
}

function formatCallTime(totalSeconds: number) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

type StageProps = { slug: string; initialProvider: Provider };

export function SagaStage(props: StageProps) {
  const [allowed, setAllowed] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let permission: PermissionStatus | undefined;
    const sync = () => {
      if (permission?.state !== "granted") setAllowed(false);
    };
    // Some browsers support microphone capture but not this permission query.
    navigator.permissions?.query({ name: "microphone" as PermissionName }).then((status) => {
      if (!active) return;
      permission = status;
      if (status.state === "granted") setAllowed(true);
      status.addEventListener("change", sync);
    }).catch(() => {});
    return () => {
      active = false;
      permission?.removeEventListener("change", sync);
    };
  }, []);

  async function requestMicrophone() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(window.isSecureContext ? "This browser doesn't support microphone access. Try Chrome." : "Open the HTTPS demo link to allow microphone access.");
      return;
    }
    setRequesting(true);
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Joining a session starts its own capture. Don't leave the lobby recording.
      stream.getTracks().forEach((track) => track.stop());
      setAllowed(true);
    } catch (cause) {
      setError(cause instanceof DOMException && cause.name === "NotAllowedError"
        ? "Allow microphone access in your browser's site settings, then try again."
        : "Couldn't access a microphone. Check that one is connected and available, then try again.");
    } finally {
      setRequesting(false);
    }
  }

  if (allowed) return <DemoStage {...props} />;
  return (
    <main className="grid min-h-screen place-items-center bg-[#151719] px-5 text-[#F5F6F4]">
      <section aria-labelledby="mic-title" className={`${entryCard} flex w-full max-w-md flex-col gap-4`}>
        <Mic aria-hidden="true" className="size-6" />
        <h1 id="mic-title" className="text-2xl font-semibold">Allow your microphone</h1>
        <p className="text-sm leading-6 text-[#BEC4C7]">Saga needs microphone permission before you enter. The voice session starts only when you join.</p>
        {error && <p role="alert" className="text-sm text-[#F1D592]">{error}</p>}
        <button type="button" disabled={requesting} onClick={requestMicrophone} className={`${entryButton} self-start disabled:opacity-60`}>
          {requesting ? "Waiting for permission…" : error ? "Try again" : "Allow microphone"}
        </button>
      </section>
    </main>
  );
}

function DemoStage({ slug, initialProvider }: StageProps) {
  const demoRef = useRef<DemoHandle | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const runningRef = useRef(false);
  const runIdRef = useRef(0);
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
  const [audioLevel, setAudioLevel] = useState(0);
  const [callSeconds, setCallSeconds] = useState(0);
  const [provider, setProvider] = useState(initialProvider);
  const [entry, setEntryState] = useState<"welcome" | "choose" | "studio" | "studio-preview" | "walkthrough">("welcome");
  const [copiedLink, setCopiedLink] = useState(false);
  const [isSafari, setIsSafari] = useState(false);
  const [joined, setJoinedState] = useState(false);

  const navigateView = useCallback(
    (next: "welcome" | "choose" | "studio" | "studio-preview" | "walkthrough", nextProvider?: Provider) => {
      setEntryState(next);
      if (typeof window === "undefined") return;
      const url = new URL(window.location.href);
      if (next === "welcome") url.searchParams.delete("view");
      else url.searchParams.set("view", next);
      url.searchParams.set("provider", nextProvider ?? provider);
      window.history.pushState({ view: next }, "", `${url.pathname}${url.search}`);
    },
    [provider]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsSafari(/^((?!chrome|android|crios|fxios|edg).)*safari/i.test(window.navigator.userAgent));
    const readView = (): "welcome" | "choose" | "studio" | "studio-preview" | "walkthrough" => {
      const v = new URLSearchParams(window.location.search).get("view");
      if (v === "choose" || v === "studio" || v === "studio-preview" || v === "walkthrough") return v;
      return "welcome";
    };
    const initial = readView();
    if (initial !== "welcome") setEntryState(initial);

    const onPopState = () => {
      const next = readView();
      if (next !== "walkthrough" && joinedRef.current) {
        realtimeRef.current?.disconnect();
        joinedRef.current = false;
        setJoinedState(false);
        setConnecting(false);
        setPresence("Ready");
      }
      setEntryState(next);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (!joined) {
      setCallSeconds(0);
      return;
    }
    const id = window.setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [joined]);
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

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(id);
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
    setConnecting(false);
    if (speakingTimerRef.current) window.clearTimeout(speakingTimerRef.current);
    setSessionNote(null);
    setMuted(false);
    setPresence("Ready");
  }, [cancelApproval, setJoined]);

  const joinSession = async (overrideProvider?: Provider) => {
    const activeProvider = overrideProvider ?? provider;
    // Mount the bridge before connecting, without leaving the Join click handler.
    flushSync(() => navigateView("walkthrough", activeProvider));
    const bridge = demoRef.current;
    if (!bridge) return;
    setSessionError(null);
    setSessionNote(null);
    setConnecting(true);

    try {
      await realtimeRef.current?.connect({
        provider: activeProvider,
        demoSlug: slug,
        bridge,
        tourController: tourRef.current,
        onAudioLevel: setAudioLevel,
        onStatus: (status, detail) => {
          if (status !== "connecting") setConnecting(false);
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
      setConnecting(false);
      setJoined(false);
      setPresence("Ready");
      setSessionError(error instanceof Error ? error.message : "The voice session could not start.");
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    realtimeRef.current?.setMuted(next);
  };

  const switchProvider = async (nextProvider: Provider) => {
    if (nextProvider === provider) return;
    setProvider(nextProvider);
    setSessionError(null);
    if (joinedRef.current) {
      endSession();
      await joinSession(nextProvider);
    }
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
    : presence === "Speaking" || audioLevel > 0.02
      ? "speaking"
      : presence === "Acting"
        ? "acting"
        : joined
          ? "listening"
          : "offline";

  const latest = log[0];
  const history = log.slice(1);
  const activeIndex = steps.findIndex((step) => step.state === "active");

  if (entry !== "walkthrough") {
    return (
      <main className="grid min-h-screen place-items-center bg-[#151719] px-5 py-10 text-[#F5F6F4] antialiased">
        {entry === "welcome" ? (
          <section aria-labelledby="welcome-title" className={`${entryCard} flex w-full max-w-xl flex-col gap-6`}>
            {isSafari ? (
              <div
                role="alert"
                className="rounded-xl border border-[#8A6D2F]/50 bg-[#2A2316] px-3.5 py-2.5 text-[13px] leading-5 text-[#F1D592]"
              >
                This website works better in Chrome. Please use Chrome instead.
              </div>
            ) : null}
            <div>
              <h1 id="welcome-title" className="text-3xl font-semibold tracking-tight">This is a demo of Saga</h1>
              <p className="mt-3 text-sm leading-6 text-[#BEC4C7]">
                Saga joins your visitor in a live voice session and operates the real product UI.<br />
                Ask a question and Saga answers by changing what you see on screen.
              </p>
            </div>
            <p className="text-sm leading-6 text-[#BEC4C7]">
              Saga is powered by OpenAI, ElevenLabs, and Inworld realtime models. Which one are you most interested in?
            </p>
            <div role="radiogroup" aria-label="Voice provider" className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {providers.map(({ id, label }) => {
                const selected = provider === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={label}
                    onClick={() => setProvider(id)}
                    className={`flex h-14 items-center justify-center rounded-xl border px-4 transition-colors ${
                      selected
                        ? "border-[#9DB8EE] bg-[#283244] text-white"
                        : "border-[#393D40] bg-[#151719] text-[#BEC4C7] hover:border-[#4A4F53] hover:text-white"
                    } ${focusRing}`}
                  >
                    <ProviderLogo provider={id} className="h-6 w-auto max-w-[136px]" />
                  </button>
                );
              })}
            </div>
            <button type="button" className={`${entryButton} self-start`} onClick={() => navigateView("choose")}>
              Continue
            </button>
          </section>
        ) : entry === "choose" ? (
          <section className="w-full max-w-3xl" aria-labelledby="chooser-title">
            <button
              type="button"
              className={`mb-4 inline-flex items-center gap-1.5 rounded px-1 py-0.5 text-sm text-[#BEC4C7] transition-colors hover:text-white ${focusRing}`}
              onClick={() => navigateView("welcome")}
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back
            </button>
            <h1 id="chooser-title" className="mb-5 text-3xl font-semibold tracking-tight">Explore Saga</h1>
            <div className="grid gap-4 md:grid-cols-2">
              <section aria-labelledby="studio-card-title" className={`${entryCard} flex min-w-0 flex-col gap-5`}>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-[#8A9094]">For product teams</p>
                  <h2 id="studio-card-title" className="mt-1.5 text-2xl font-semibold tracking-tight">Saga Studio</h2>
                </div>
                <p className="text-sm leading-6 text-[#BEC4C7]">
                  Connect your product repo and a short brief to turn real UI components into a shareable voice walkthrough.
                </p>
                <button type="button" className={`${entryButton} mt-auto self-start`} onClick={() => navigateView("studio")}>
                  Try creating one
                </button>
              </section>
              <section aria-labelledby="walkthrough-card-title" className={`${entryCard} flex min-w-0 flex-col gap-5`}>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-[#8A9094]">For visitors</p>
                  <h2 id="walkthrough-card-title" className="mt-1.5 text-2xl font-semibold tracking-tight">Saga Walkthrough</h2>
                </div>
                <p className="text-sm leading-6 text-[#BEC4C7]">
                  Join a live voice session where Saga drives Relay on screen, answers questions mid-tour, and pauses before publishing.
                </p>
                <button type="button" className={`${entryButton} mt-auto self-start`} onClick={() => void joinSession()}>
                  Try a walkthrough
                </button>
              </section>
            </div>
          </section>
        ) : entry === "studio" ? (
          <section className="w-full max-w-2xl" aria-labelledby="studio-page-title">
            <div className="mb-4 flex items-center justify-between">
              <button
                type="button"
                className={`inline-flex items-center gap-1.5 rounded px-1 py-0.5 text-sm text-[#BEC4C7] transition-colors hover:text-white ${focusRing}`}
                onClick={() => navigateView("choose")}
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                Back
              </button>
              <button type="button" className={`rounded px-1 text-sm text-[#8A9094] hover:text-white ${focusRing}`} onClick={() => navigateView("welcome")}>
                Home
              </button>
            </div>
            <form
              className={`${entryCard} flex flex-col gap-5`}
              onSubmit={(event) => {
                event.preventDefault();
                navigateView("studio-preview");
              }}
            >
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-[#8A9094]">Saga Studio</p>
                <h1 id="studio-page-title" className="mt-1 text-2xl font-semibold tracking-tight">Relay Inbox rules</h1>
              </div>
              <div className="rounded-xl border border-[#323639] bg-[#151719] p-3.5">
                <div className="flex items-center justify-between text-xs text-[#8A9094]">
                  <span>Repository</span>
                  <span className="font-mono text-[#BEC4C7]">main · 2 screens · 3 controls</span>
                </div>
                <input
                  type="url"
                  name="repository"
                  aria-label="GitHub repository"
                  defaultValue="https://github.com/relay-hq/relay"
                  className={`mt-2 h-9 w-full rounded-lg border border-[#393D40] bg-[#202326] px-3 font-mono text-[13px] text-[#F5F6F4] ${focusRing}`}
                />
              </div>
              <div className="rounded-xl border border-[#323639] bg-[#151719] p-3.5">
                <div className="flex items-center justify-between text-xs text-[#8A9094]">
                  <span>Demo brief</span>
                  <span className="font-mono text-[#BEC4C7]">brief.md</span>
                </div>
                <textarea
                  rows={2}
                  aria-label="Demo brief"
                  defaultValue="Walk visitors through Relay Inbox rules: start in draft mode, turn on auto-draft replies, show external approval guardrail, pause before Publish Live."
                  className={`mt-2 w-full resize-none rounded-lg border border-[#393D40] bg-[#202326] px-3 py-2 text-[13px] leading-5 text-[#D5D9DB] ${focusRing}`}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => navigateView("choose")}
                  className={`inline-flex min-h-11 items-center rounded-lg border border-[#393D40] px-4 text-sm font-medium text-[#D5D9DB] transition-colors hover:bg-[#2A2E31] ${focusRing}`}
                >
                  Cancel
                </button>
                <button type="submit" className={`${entryButton} gap-1.5`}>
                  Generate walkthrough
                  <ArrowRight className="size-4" aria-hidden="true" />
                </button>
              </div>
            </form>
          </section>
        ) : (
          <section className="w-full max-w-2xl" aria-labelledby="studio-preview-title">
            <div className="mb-4 flex items-center justify-between">
              <button
                type="button"
                className={`inline-flex items-center gap-1.5 rounded px-1 py-0.5 text-sm text-[#BEC4C7] transition-colors hover:text-white ${focusRing}`}
                onClick={() => navigateView("studio")}
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                Edit brief
              </button>
              <button type="button" className={`rounded px-1 text-sm text-[#8A9094] hover:text-white ${focusRing}`} onClick={() => navigateView("welcome")}>
                Home
              </button>
            </div>
            <div className={`${entryCard} flex flex-col gap-5`}>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-[#8A9094]">Saga Studio · Preview</p>
                <h1 id="studio-preview-title" className="mt-1 text-2xl font-semibold tracking-tight">Relay Inbox rules walkthrough</h1>
              </div>

              <div className="rounded-xl border border-[#323639] bg-[#151719] p-4">
                <p className="text-xs font-medium text-[#8A9094]">Generated walkthrough steps</p>
                <ol className="mt-3 flex flex-col gap-3.5">
                  <li className="flex items-start gap-3">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#2C3034] text-[11px] font-medium leading-none tabular-nums text-[#F5F6F4]">
                      1
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium leading-[20px] text-[#F5F6F4]">Start in draft-only mode</p>
                      <p className="mt-0.5 text-[12px] leading-[17px] text-[#8A9094]">
                        Highlight Publish Live and explain that changes stay in draft until approved.
                      </p>
                    </div>
                    <div
                      aria-hidden="true"
                      className="shrink-0 rounded-lg border border-[#393D40] bg-[#EFEFED] px-2.5 py-1.5 shadow-sm"
                    >
                      <span className="inline-flex items-center rounded-[5px] bg-[#1D2024] px-2 py-0.5 text-[10px] font-medium text-[#F7F7F5] ring-1 ring-[#426FC7]">
                        Publish Live
                      </span>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#2C3034] text-[11px] font-medium leading-none tabular-nums text-[#F5F6F4]">
                      2
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium leading-[20px] text-[#F5F6F4]">Turn on auto-draft replies</p>
                      <p className="mt-0.5 text-[12px] leading-[17px] text-[#8A9094]">
                        Toggle Auto-draft replies on and confirm the observed state change.
                      </p>
                    </div>
                    <div
                      aria-hidden="true"
                      className="flex shrink-0 items-center gap-2 rounded-lg border border-[#393D40] bg-[#EFEFED] px-2.5 py-1.5 shadow-sm"
                    >
                      <span className="text-[10px] font-medium text-[#22252A]">Auto-draft</span>
                      <span className="relative inline-flex h-[14px] w-[24px] items-center rounded-full bg-[#2F7D4E] p-[2px] ring-1 ring-[#426FC7]">
                        <span className="ml-auto size-[10px] rounded-full bg-white shadow-xs" />
                      </span>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#2C3034] text-[11px] font-medium leading-none tabular-nums text-[#F5F6F4]">
                      3
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium leading-[20px] text-[#F5F6F4]">Check the external email guardrail</p>
                      <p className="mt-0.5 text-[12px] leading-[17px] text-[#8A9094]">
                        Switch to Inbox and spotlight an external thread held for human approval.
                      </p>
                    </div>
                    <div
                      aria-hidden="true"
                      className="shrink-0 rounded-lg border border-[#393D40] bg-[#EFEFED] px-2 py-1.5 shadow-sm"
                    >
                      <span className="inline-flex items-center rounded-full bg-[#E7DEC1] px-2 py-0.5 text-[10px] font-medium text-[#755A1A] ring-1 ring-[#426FC7]">
                        Held for approval
                      </span>
                    </div>
                  </li>
                </ol>
              </div>

              <div className="rounded-xl border border-[#323639] bg-[#151719] p-4">
                <p className="text-xs font-medium text-[#8A9094]">Derived visitor Q&A from repo</p>
                <dl className="mt-3 divide-y divide-white/8">
                  {[
                    {
                      q: "What happens to external emails?",
                      a: "External threads (customers, investors, vendors) stay held for human approval in the Inbox tab instead of sending automatically.",
                    },
                    {
                      q: "Can Saga publish Inbox rules on its own?",
                      a: "No. Publish Live requires explicit human confirmation in the UI before any rule change is saved.",
                    },
                    {
                      q: "What if a visitor asks a question mid-tour?",
                      a: "Saga detours to show the answer in the live UI, preserves the remaining steps, and offers to resume.",
                    },
                  ].map((faq) => (
                    <div key={faq.q} className="py-2.5 first:pt-0 last:pb-0">
                      <dt className="text-[13px] font-medium text-[#F5F6F4]">{faq.q}</dt>
                      <dd className="mt-0.5 text-[12px] leading-[17px] text-[#9AA0A4]">{faq.a}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#323639] bg-[#151719] px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[#8A9094]">Walkthrough link</p>
                  <p className="truncate font-mono text-[12px] text-[#D5D9DB]">saga.andrewsoonqn.chatgpt.site/demo/feature-preview</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText("https://saga.andrewsoonqn.chatgpt.site/demo/feature-preview?view=walkthrough");
                    setCopiedLink(true);
                    window.setTimeout(() => setCopiedLink(false), 1800);
                  }}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#393D40] bg-[#202326] px-3 text-xs font-medium text-[#D5D9DB] transition-colors hover:bg-[#2A2E31] hover:text-white ${focusRing}`}
                >
                  {copiedLink ? <Check className="size-3.5 text-[#8FD3A8]" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
                  {copiedLink ? "Copied" : "Copy link"}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => navigateView("choose")}
                  className={`inline-flex min-h-11 items-center rounded-lg border border-[#393D40] px-4 text-sm font-medium text-[#D5D9DB] transition-colors hover:bg-[#2A2E31] ${focusRing}`}
                >
                  Done
                </button>
                <button type="button" onClick={() => void joinSession()} className={`${entryButton} gap-1.5`}>
                  Open live walkthrough
                  <ArrowRight className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </section>
        )}
      </main>
    );
  }

  return (
    <main className="relative min-h-screen bg-[#151719] text-[#F5F6F4] antialiased">
      <h1 className="sr-only">Saga live demo of Relay Inbox rules</h1>
      <div className="grid gap-5 p-6 pb-[124px] md:pb-[100px] lg:h-screen lg:grid-cols-[minmax(0,72fr)_minmax(296px,28fr)]">
        {/* Product viewport */}
        <section
          aria-label="Relay product"
          className="relative flex min-h-[560px] flex-col overflow-hidden rounded-[14px] border border-[#393D40] bg-[#FCFCFA]"
        >
          <div className="flex h-9 shrink-0 items-center gap-2 border-b border-[#2C3033] bg-[#202326] px-3.5">
            <span className="grid size-5 place-items-center rounded-md bg-[#F5F6F4] text-[#151719]">
              <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-3.5">
                <path d="M2 5h11m-3-3 3 3-3 3M14 11H3m3-3-3 3 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="text-[13px] font-semibold text-[#F5F6F4]">Relay</span>
            <span className="ml-auto grid size-6 place-items-center rounded-full bg-[#D5E0F7] text-[10px] font-semibold text-[#25334C]">AS</span>
          </div>

          <div ref={viewportRef} className="relative min-h-0 flex-1 overflow-hidden">
            <DemoBridge
              ref={demoRef}
              onPendingConfirmChange={setPendingConfirm}
              onHighlight={setSpotlight}
              onAction={(entry) => remember({ ...entry, tool: entry.tool ?? "click" })}
            />
            <SpotlightOverlay containerRef={viewportRef} target={spotlight} />
          </div>
        </section>

        {/* Saga rail */}
        <aside aria-label="Saga" className="flex min-h-0 flex-col overflow-y-auto rounded-[14px] bg-[#202326] p-4">
          <div className="flex items-center gap-2.5">
            <div className="shrink-0 overflow-hidden rounded-full ring-1 ring-white/10">
              <Avatar
                size={34}
                name="Saga Guide"
                variant="beam"
                colors={["#7178EF", "#A9C6FF", "#EDF4FF", "#515BC1", "#8FD3A8"]}
              />
            </div>
            <div className="flex min-w-0 items-baseline gap-2.5">
              <p className="text-[16px] font-semibold leading-[22px] tracking-[-0.015em]">Saga</p>
              {joined ? (
                <span className="font-mono text-[12px] tabular-nums text-[#8A9094]">
                  {formatCallTime(callSeconds)}
                </span>
              ) : null}
            </div>
          </div>
          <HexWaveform mode={voiceMode} level={audioLevel} className="mt-3 h-[64px] w-full" />

          {sessionError ? (
            <p className="mt-3 rounded-[8px] bg-[#3A2225] px-3 py-2 text-[12px] leading-[17px] text-[#F2B8BE]">{sessionError}</p>
          ) : sessionNote ? (
            <p className="mt-3 rounded-[8px] bg-[#151719] px-3 py-2 text-[12px] leading-[17px] text-[#AAB0B3]">{sessionNote}</p>
          ) : null}

          <div className="mt-5">
            <h2 className="mb-3 text-[12px] font-medium leading-[17px] text-[#8A9094]">Walkthrough</h2>
            <ol className="flex flex-col">
              {steps.map((step, index) => {
                const isLast = index === steps.length - 1;
                const isDone = step.state === "done";
                const isActive = step.state === "active";
                return (
                  <li key={step.title} className="relative flex items-start gap-3 pb-3.5 last:pb-0">
                    {!isLast ? (
                      <span
                        aria-hidden="true"
                        className={`absolute left-[9.5px] top-[23px] bottom-[3px] w-px ${
                          isDone ? "bg-[#8FD3A8]/50" : "bg-white/12"
                        }`}
                      />
                    ) : null}
                    <span
                      aria-hidden="true"
                      className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-medium leading-none tabular-nums transition-colors ${
                        isDone
                          ? "bg-[#8FD3A8]/18 text-[#8FD3A8] ring-1 ring-[#8FD3A8]/40"
                          : isActive
                            ? "bg-[#F5F6F4] text-[#151719]"
                            : "bg-[#151719] text-[#7E858A] ring-1 ring-white/14"
                      }`}
                    >
                      {isDone ? <Check className="size-3 stroke-[2.5]" /> : <span className="-translate-y-[0.5px]">{index + 1}</span>}
                    </span>
                    <div className="min-w-0">
                      <p
                        className={`text-[13px] leading-[20px] ${
                          isActive
                            ? "font-medium text-[#F5F6F4]"
                            : isDone
                              ? "font-normal text-[#BEC4C7]"
                              : "font-normal text-[#7E858A]"
                        }`}
                      >
                        {step.title}
                      </p>
                      {detour && index === activeIndex ? (
                        <p className="mt-0.5 text-[12px] leading-[16px] text-[#9DB8EE]">
                          Answering your question
                        </p>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="mt-5 border-t border-white/8 pt-4" aria-live="polite">
            <h2 className="mb-2 text-[12px] font-medium leading-[17px] text-[#8A9094]">Live UI log</h2>
            <div className="rounded-[9px] border border-white/8 bg-[#151719] px-3 py-2">
              {latest ? (
                <>
                  <div className="flex items-center gap-2 text-[11px] leading-4">
                    <span className={`size-1.5 shrink-0 rounded-full ${latest.ok ? "bg-[#8FD3A8]" : "bg-[#F08A93]"}`} aria-hidden="true" />
                    <span className="truncate text-[#D5D9DB]">{latest.detail.replace(/^Observed:\s*/, "")}</span>
                    {history.length ? (
                      <button
                        type="button"
                        aria-expanded={historyOpen}
                        onClick={() => setHistoryOpen((open) => !open)}
                        className={`ml-auto shrink-0 inline-flex items-center gap-0.5 rounded text-[11px] text-[#7E858A] hover:text-[#D5D9DB] ${focusRing}`}
                      >
                        <ChevronDown className={`size-3 transition-transform ${historyOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                        {history.length}
                      </button>
                    ) : null}
                  </div>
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
                <p className="truncate text-[11px] leading-4 text-[#6B7276]">Waiting for first product action</p>
              )}
            </div>
          </div>

          <div className="mt-auto pt-3">
            <div
              role="radiogroup"
              aria-label="Voice provider"
              className="grid grid-cols-3 rounded-[9px] bg-[#151719] p-0.5"
            >
              {(
                [
                  { id: "openai", label: "OpenAI" },
                  { id: "elevenlabs", label: "ElevenLabs" },
                  { id: "inworld", label: "Inworld" },
                ] as const
              ).map((item) => {
                const active = provider === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => void switchProvider(item.id)}
                    className={`h-7 rounded-[7px] text-[12px] font-medium transition-colors ${
                      active ? "bg-[#2C3034] text-[#F5F6F4]" : "text-[#8A9094] hover:text-[#D5D9DB]"
                    } ${focusRing}`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-3.5 overflow-hidden rounded-xl border border-white/10 bg-[#151719]">
              <div className="divide-y divide-white/10">
                <button
                  type="button"
                  onClick={() => {
                    if (joined) {
                      try {
                        realtimeRef.current?.sendTextMessage("What happens to external emails? Show me in the Inbox tab.");
                        return;
                      } catch {}
                    }
                    void explainExternal();
                  }}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12px] leading-[17px] text-[#D5D9DB] transition-colors hover:bg-white/5 hover:text-[#F5F6F4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400"
                >
                  <span className="truncate">What happens to external emails?</span>
                  <ArrowUpRight className="size-3.5 shrink-0 text-[#6B7276]" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (joined) {
                      try {
                        realtimeRef.current?.sendTextMessage("Publish Inbox rules live now.");
                        return;
                      } catch {}
                    }
                    void publishLive();
                  }}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12px] leading-[17px] text-[#D5D9DB] transition-colors hover:bg-white/5 hover:text-[#F5F6F4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400"
                >
                  <span className="truncate">Publish Inbox rules</span>
                  <ArrowUpRight className="size-3.5 shrink-0 text-[#6B7276]" aria-hidden="true" />
                </button>
              </div>
              <form onSubmit={submitText} className="border-t border-white/10">
                <label htmlFor="quick-test" className="sr-only">
                  {joined ? "Type to Saga" : "Type a question"}
                </label>
                <input
                  id="quick-test"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  placeholder={joined ? "Type a question to Saga..." : "Ask a question..."}
                  className="h-9 w-full bg-transparent px-3 text-[12px] text-[#F5F6F4] outline-none placeholder:text-[#6B7276]"
                />
              </form>
            </div>
          </div>
        </aside>
      </div>

      <nav
        aria-label="Call controls"
        className="fixed inset-x-0 bottom-0 z-50 grid justify-items-center gap-2 border-t border-[#2C3033] bg-[#151719] px-6 py-3 md:grid-cols-[1fr_auto_1fr] md:items-center"
      >
        <div className="flex min-w-0 items-center md:col-start-1 md:justify-self-start">
          <h1 className="truncate text-[20px] font-semibold tracking-[-0.02em] text-[#F5F6F4]">
            Product guide for Relay
          </h1>
        </div>
        <div className="flex items-center gap-1 rounded-[26px] border border-[#393D40] bg-[#202326] p-1.5 shadow-[0_6px_20px_#0003] md:col-start-2">
          <button
            type="button"
            onClick={toggleMute}
            disabled={!joined}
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
          <button
            type="button"
            onClick={() => {
              resetDemo();
              navigateView("choose");
            }}
            className={`${dockButton} bg-[#3A2225] text-[#F2B8BE] hover:bg-[#45282C]`}
          >
            <PhoneOff className="size-4" aria-hidden="true" />
            End
          </button>
        </div>
        <div className="flex min-w-0 items-center gap-2 whitespace-nowrap text-[12px] text-[#AAB0B3] md:justify-self-end">
          Voice by <ProviderLogo provider={provider} className="h-6 w-auto max-w-[132px] text-[#F5F6F4]" />
        </div>
      </nav>
    </main>
  );
}
