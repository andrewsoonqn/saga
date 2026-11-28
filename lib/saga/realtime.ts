import {
  dispatchSagaTool,
  SAGA_TOOL_DEFINITIONS,
  type ActionResult,
  type SagaToolCall,
  type SagaToolResult,
  type SagaUiBridge,
  type ScreenState,
} from "@/lib/saga/actions";
import type { SagaTourController } from "@/lib/saga/tour";

export type { SagaToolCall, SagaToolName, SagaToolResult } from "@/lib/saga/actions";

export const sagaVoiceProviders = ["openai", "elevenlabs", "inworld"] as const;

export type SagaVoiceProvider = (typeof sagaVoiceProviders)[number];

export type RealtimeSessionRequest = {
  provider: SagaVoiceProvider;
  demoSlug?: string;
  instructions?: string;
};

export type RealtimeSession = {
  provider: SagaVoiceProvider;
  clientSecret?: string;
  signedUrl?: string;
  sessionToken?: string;
  endpoint?: string;
  model?: string;
  expiresAt?: string;
  sessionId?: string;
  iceServers?: RTCIceServer[];
};

export type SagaRealtimeStatus = "idle" | "connecting" | "connected" | "disconnected" | "error";

export type SagaTranscriptEvent = {
  role: "user" | "agent" | "system";
  text: string;
  final: boolean;
};

export type SagaToolEvent = {
  name: string;
  status: "started" | "completed" | "failed";
  result?: SagaToolResult;
  detail?: string;
};

export type SagaRealtimeConnectOptions = {
  provider: SagaVoiceProvider;
  demoSlug?: string;
  instructions?: string;
  bridge: SagaUiBridge;
  tourController?: SagaTourController | null;
  onStatus?: (status: SagaRealtimeStatus, detail?: string) => void;
  onTranscript?: (event: SagaTranscriptEvent) => void;
  onToolEvent?: (event: SagaToolEvent) => void;
  onAudioLevel?: (level: number) => void;
};

export interface RealtimeProviderAdapter {
  provider: SagaVoiceProvider;
  connect(): Promise<void>;
  disconnect(): void;
  setMuted(muted: boolean): void;
  sendTextMessage(text: string): void;
}

type AdapterContext = {
  demoSlug?: string;
  instructions?: string;
  bridge: SagaUiBridge;
  tourController?: SagaTourController | null;
  onStatus: (status: SagaRealtimeStatus, detail?: string) => void;
  onTranscript: (event: SagaTranscriptEvent) => void;
  onToolEvent: (event: SagaToolEvent) => void;
  onAudioLevel?: (level: number) => void;
};

type SessionResponse = Record<string, unknown> & {
  ok?: boolean;
  error?: {
    code?: string;
    message?: string;
  };
};

function noopStatus(_status: SagaRealtimeStatus, _detail?: string) {}
function noopTranscript(_event: SagaTranscriptEvent) {}
function noopToolEvent(_event: SagaToolEvent) {}

function normalizeContext(options: SagaRealtimeConnectOptions): AdapterContext {
  return {
    demoSlug: options.demoSlug,
    instructions: options.instructions,
    bridge: options.bridge,
    tourController: options.tourController,
    onStatus: options.onStatus ?? noopStatus,
    onTranscript: options.onTranscript ?? noopTranscript,
    onToolEvent: options.onToolEvent ?? noopToolEvent,
    onAudioLevel: options.onAudioLevel,
  };
}

function guardContext(context: AdapterContext, isCurrent: () => boolean): AdapterContext {
  return {
    ...context,
    onStatus: (...args) => { if (isCurrent()) context.onStatus(...args); },
    onTranscript: (event) => { if (isCurrent()) context.onTranscript(event); },
    onToolEvent: (event) => { if (isCurrent()) context.onToolEvent(event); },
  };
}

export function sagaClientInstructions(demoSlug?: string, customInstructions?: string): string {
  return [
    "LANGUAGE: Always speak and transcribe strictly in English. Never switch to Spanish or any other language.",
    "Saga Voice Agent Directive: You are Saga, a warm, consultative live voice guide helping visitors on behalf of Relay.",
    demoSlug ? `The current demo is: ${demoSlug}.` : "The current demo is a controlled product feature preview.",
    "Screens and targets: rules (auto-draft-switch, external-approval-switch, publish-live-btn); preview (preview-internal-row, preview-external-row, preview-renewal-row).",
    "Follow this exact 4-phase conversation flow:",
    "PHASE 1 — ORIENTATION (do NOT call any UI tools yet): Greet the visitor warmly: introduce yourself as Saga helping on behalf of Relay, briefly mention you will walk them through Relay's Inbox rules, and ask them to tell you a bit about themselves and what inbox pain point they're trying to solve. Then STOP and wait for their reply.",
    "PHASE 2 — TAILOR & ASK PERMISSION (still do NOT call UI tools yet): After the visitor shares their role or pain point, acknowledge it specifically, explain in 1-2 short sentences how Relay can solve it right away and save them hours of repetitive email triage without risking external sends, then ask: 'May I start the demo? Feel free to ask me any questions along the way.' Then STOP and wait for them to say yes.",
    "PHASE 3 — LIVE WALKTHROUGH (only after the visitor says yes/go ahead): Drive the real product UI through all 3 steps smoothly, calling at most ONE UI tool per speaking turn and using no spoken preamble. When introducing a target, call highlight silently first. Explain the target in 1-2 sentences only after highlight succeeds:",
    '  1. Highlight publish-live-btn with label "Drafts stay safe until published". Explain Relay starts narrow in draft-only mode.',
    "  2. Highlight auto-draft-switch, then click auto-draft-switch to enable auto-draft replies. Confirm the observed result.",
    '  3. Navigate to preview and highlight preview-external-row with label "External email is held for approval". Explain external customer/investor emails stay held for human approval.',
    "DETOURS: ONLY call start_detour if the visitor explicitly interrupts mid-walkthrough with a question (never during Phase 1 or Phase 2, and never on silence/noise). Answer their question by driving the UI, then immediately call resume_tour and smoothly finish the remaining walkthrough steps.",
    "PHASE 4 — WRAP-UP: After step 3 finishes, ask: 'Do you have any more questions, or would you like to publish these rules live?' If they ask to publish, ask for explicit confirmation in the UI before claiming success. If they have no more questions, close warmly by saying we'll send a follow-up email with a summary and thank them for their time.",
    "HONESTY: Wait for each tool result before confirming an action. Only claim success when ok=true. Never fabricate a UI action.",
    "Available UI tools: get_screen_state, navigate, highlight, click, start_detour, resume_tour.",
    customInstructions?.trim() ? `Additional host instructions: ${customInstructions.trim()}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

async function requestRealtimeSession(request: RealtimeSessionRequest): Promise<RealtimeSession> {
  const response = await fetch("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });

  let data: SessionResponse;
  try {
    data = (await response.json()) as SessionResponse;
  } catch {
    throw new Error(`Session request failed with HTTP ${response.status}.`);
  }

  if (!response.ok || data.ok !== true) {
    throw new Error(data.error?.message ?? `Session request failed with HTTP ${response.status}.`);
  }

  const iceServers = Array.isArray(data.iceServers) ? (data.iceServers as RTCIceServer[]) : undefined;

  return {
    provider: request.provider,
    clientSecret: typeof data.clientSecret === "string" ? data.clientSecret : undefined,
    signedUrl: typeof data.signedUrl === "string" ? data.signedUrl : undefined,
    sessionToken: typeof data.sessionToken === "string" ? data.sessionToken : undefined,
    endpoint: typeof data.endpoint === "string" ? data.endpoint : undefined,
    model: typeof data.model === "string" ? data.model : undefined,
    expiresAt: typeof data.expiresAt === "string" ? data.expiresAt : undefined,
    sessionId: typeof data.sessionId === "string" ? data.sessionId : undefined,
    iceServers,
  };
}

function isActionResult(value: SagaToolResult): value is ActionResult {
  return "ok" in value;
}

async function executeSagaTool(
  context: AdapterContext,
  call: SagaToolCall,
  isCurrent: () => boolean
): Promise<SagaToolResult> {
  context.onToolEvent({ name: call.name, status: "started" });

  try {
    if (!isCurrent()) return { ok: false, screenId: "unknown", detail: "Session ended." };
    const result = await dispatchSagaTool(context.bridge, context.tourController ?? null, call);
    context.onToolEvent({
      name: call.name,
      status: isActionResult(result) && !result.ok ? "failed" : "completed",
      result,
      detail: isActionResult(result) ? result.detail : undefined,
    });
    return result;
  } catch (error) {
    const result: ActionResult = {
      ok: false,
      screenId: "unknown",
      detail: error instanceof Error ? error.message : String(error),
    };
    context.onToolEvent({ name: call.name, status: "failed", result, detail: result.detail });
    return result;
  }
}

function parseEventData(data: unknown): Record<string, unknown> | null {
  if (typeof data !== "string") {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(data);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}

function errorDetail(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 1800): Promise<void> {
  if (pc.iceGatheringState === "complete") {
    return;
  }

  await new Promise<void>((resolve) => {
    let done = false;
    let candidateTimer: number | undefined;

    const finish = () => {
      if (done) {
        return;
      }
      done = true;
      window.clearTimeout(candidateTimer);
      window.clearTimeout(timeout);
      pc.removeEventListener("icegatheringstatechange", onStateChange);
      pc.removeEventListener("icecandidate", onCandidate);
      resolve();
    };

    const onStateChange = () => {
      if (pc.iceGatheringState === "complete") {
        finish();
      }
    };

    const onCandidate = (event: RTCPeerConnectionIceEvent) => {
      if (!event.candidate) {
        finish();
        return;
      }
      window.clearTimeout(candidateTimer);
      candidateTimer = window.setTimeout(finish, 450);
    };

    const timeout = window.setTimeout(finish, timeoutMs);
    pc.addEventListener("icegatheringstatechange", onStateChange);
    pc.addEventListener("icecandidate", onCandidate);
  });
}

async function getMicrophoneTrack(): Promise<{ stream: MediaStream; track: MediaStreamTrack } | null> {
  if (!navigator.mediaDevices?.getUserMedia) {
    return null;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    const track = stream.getAudioTracks()[0];
    if (track) return { stream, track };
    stream.getTracks().forEach((track) => track.stop());
    return null;
  } catch {
    return null;
  }
}

function createRemoteAudioElement(): HTMLAudioElement {
  const audio = document.createElement("audio");
  audio.autoplay = true;
  audio.style.display = "none";
  document.body.appendChild(audio);
  return audio;
}

function cleanupRemoteAudio(audio: HTMLAudioElement | null) {
  if (!audio) {
    return;
  }
  audio.pause();
  audio.srcObject = null;
  audio.remove();
}

function sendJson(dc: RTCDataChannel | null | undefined, value: Record<string, unknown>): boolean {
  if (!dc || dc.readyState !== "open") {
    return false;
  }
  dc.send(JSON.stringify(value));
  return true;
}

function sendOaiTextMessage(dc: RTCDataChannel | null | undefined, text: string): boolean {
  const sent = sendJson(dc, {
    type: "conversation.item.create",
    item: {
      type: "message",
      role: "user",
      content: [{ type: "input_text", text }],
    },
  });

  if (!sent) {
    return false;
  }

  return sendJson(dc, { type: "response.create" });
}

function sendInitialOaiResponse(dc: RTCDataChannel, instructions: string) {
  sendJson(dc, {
    type: "response.create",
    response: {
      instructions:
        `${instructions}\nStart Phase 1 (Orientation) now in English. Greet the visitor warmly as Saga on behalf of Relay, briefly explain what you'll walk through, and ask them to tell you a bit about themselves and their inbox workflow. Do NOT call any UI tools yet—wait for their reply.`,
    },
  });
}

class WebRTCToolPacing {
  private isAgentSpeaking = false;
  private isOutputPlaying = false;
  private readonly waiters = new Map<() => void, boolean>();

  observe(type: unknown): void {
    if (type === "response.audio.delta" || type === "response.output_audio.delta") {
      this.isAgentSpeaking = true;
    } else if (type === "output_audio_buffer.started") {
      this.isOutputPlaying = true;
    } else if (type === "output_audio_buffer.stopped" || type === "output_audio_buffer.cleared") {
      this.isAgentSpeaking = false;
      this.isOutputPlaying = false;
    } else if (type === "response.audio.done" || type === "response.output_audio.done") {
      // Generation can finish while WebRTC is still playing buffered audio.
      this.isAgentSpeaking = false;
    } else {
      return;
    }

    if (!this.isAgentSpeaking && !this.isOutputPlaying) {
      for (const [finish, waitsForAudio] of this.waiters) {
        if (waitsForAudio) finish();
      }
    }
  }

  waitForPlayback(): Promise<void> | undefined {
    if (this.isAgentSpeaking || this.isOutputPlaying) return this.wait(7000, true);
  }

  waitForVisualBeat(): Promise<void> {
    return this.wait(450, false);
  }

  reset(): void {
    this.isAgentSpeaking = false;
    this.isOutputPlaying = false;
    for (const finish of this.waiters.keys()) finish();
  }

  private wait(ms: number, waitsForAudio: boolean): Promise<void> {
    return new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        this.waiters.delete(finish);
        resolve();
      };
      const timer = setTimeout(finish, ms);
      this.waiters.set(finish, waitsForAudio);
    });
  }
}

async function handleOaiFunctionCall(
  event: Record<string, unknown>,
  dc: RTCDataChannel | null | undefined,
  context: AdapterContext,
  isCurrent: () => boolean,
  pacing: WebRTCToolPacing,
  allowDetour = true
) {
  const name = stringValue(event.name);
  const callId = stringValue(event.call_id);

  if (!name || !callId) {
    return;
  }

  if (name === "start_detour" && !allowDetour) {
    const screen = context.bridge.get_screen_state();
    sendJson(dc, {
      type: "conversation.item.create",
      item: {
        type: "function_call_output",
        call_id: callId,
        output: JSON.stringify({
          ok: false,
          screenId: screen.screenId,
          detail: "No visitor question was received yet. Do not detour; continue the guided walkthrough.",
        }),
      },
    });
    sendJson(dc, { type: "response.create" });
    return;
  }

  const mutatesUI = name === "navigate" || name === "highlight" || name === "click";
  const playback = name === "navigate" || name === "click" ? pacing.waitForPlayback() : undefined;
  if (playback) await playback;
  if (!isCurrent()) return;

  const result = await executeSagaTool(context, {
    name,
    arguments: typeof event.arguments === "string" ? event.arguments : {},
    callId,
  }, isCurrent);

  if (!isCurrent()) return;
  if (mutatesUI) await pacing.waitForVisualBeat();
  if (!isCurrent()) return;
  sendJson(dc, {
    type: "conversation.item.create",
    item: {
      type: "function_call_output",
      call_id: callId,
      output: JSON.stringify(result),
    },
  });
  sendJson(dc, { type: "response.create" });
}

function handleOaiTranscriptEvent(event: Record<string, unknown>, context: AdapterContext) {
  if (event.type === "conversation.item.input_audio_transcription.completed") {
    const transcript = stringValue(event.transcript);
    if (transcript) {
      context.onTranscript({ role: "user", text: transcript, final: true });
    }
    return;
  }

  if (event.type === "response.output_audio_transcript.done" || event.type === "response.output_text.done") {
    const transcript = stringValue(event.transcript) ?? stringValue(event.text);
    if (transcript) {
      context.onTranscript({ role: "agent", text: transcript, final: true });
    }
    return;
  }

  if (event.type === "response.output_audio_transcript.delta" || event.type === "response.output_text.delta") {
    const delta = stringValue(event.delta);
    if (delta) {
      context.onTranscript({ role: "agent", text: delta, final: false });
    }
  }
}

function handleOaiErrorEvent(event: Record<string, unknown>, context: AdapterContext) {
  if (event.type !== "error") {
    return;
  }

  const errorObject = typeof event.error === "object" && event.error !== null
    ? (event.error as Record<string, unknown>)
    : event;
  const message = stringValue(errorObject.message) ?? "Realtime provider returned an error.";
  context.onStatus("error", message);
  context.onTranscript({ role: "system", text: message, final: true });
}

function openAudioContext(): AudioContext | null {
  try {
    const audioContext = new AudioContext();
    void audioContext.resume().catch(() => undefined);
    return audioContext;
  } catch {
    return null;
  }
}

function observeRms(analyser: AnalyserNode, sample: (rms: number, now: number) => void, interval = 0) {
  const samples = new Float32Array(analyser.fftSize);
  let lastSample = -Infinity;
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    if (now - lastSample < interval) return;
    lastSample = now;
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (const value of samples) sum += value * value;
    sample(Math.sqrt(sum / samples.length), now);
  };
  let frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}

function observeOutputLevel(analyser: AnalyserNode, onLevel: (level: number) => void) {
  let previousLevel = 0;
  return observeRms(analyser, (rms) => {
    const level = Math.min(1, Math.round(rms * 500) / 100);
    if (level !== previousLevel) {
      previousLevel = level;
      onLevel(level);
    }
  }, 60);
}

function observeStream(
  audioContext: AudioContext,
  stream: MediaStream,
  observe: (analyser: AnalyserNode) => () => void
) {
  try {
    const source = audioContext.createMediaStreamSource(stream);
    const analyser = audioContext.createAnalyser();
    source.connect(analyser);
    const stop = observe(analyser);
    return () => {
      stop();
      source.disconnect();
    };
  } catch {
    return undefined;
  }
}

type WebRTCAudioSession = {
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  audio: HTMLAudioElement | null;
  micStream: MediaStream | null;
  micTrack: MediaStreamTrack | null;
  stopOutputMeter?: () => void;
};

function createWebRTCAudioSession(
  iceServers: RTCIceServer[] | undefined,
  microphone: Awaited<ReturnType<typeof getMicrophoneTrack>>,
  isCurrent: () => boolean,
  audioContext: AudioContext | null,
  onAudioLevel?: (level: number) => void
): WebRTCAudioSession {
  const micStream = microphone?.stream ?? null;
  let session: WebRTCAudioSession | null = null;
  try {
    const pc = new RTCPeerConnection(iceServers?.length ? { iceServers } : undefined);
    const rtcSession: WebRTCAudioSession = { pc, dc: null, audio: null, micStream, micTrack: microphone?.track ?? null };
    session = rtcSession;
    const audio = rtcSession.audio = createRemoteAudioElement();
    pc.ontrack = (event) => {
      if (!isCurrent() || event.track.kind !== "audio") return;
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      audio.srcObject = stream;
      void audio.play().catch(() => undefined);
      rtcSession.stopOutputMeter?.();
      if (audioContext && onAudioLevel) {
        rtcSession.stopOutputMeter = observeStream(audioContext, stream, (analyser) =>
          observeOutputLevel(analyser, onAudioLevel));
        onAudioLevel(0);
      }
    };
    if (microphone) {
      pc.addTrack(microphone.track, microphone.stream);
    } else {
      pc.addTransceiver("audio", { direction: "recvonly" });
    }
    session.dc = pc.createDataChannel("oai-events");
    return session;
  } catch (error) {
    if (session) cleanupWebRTCAudioSession(session);
    else micStream?.getTracks().forEach((track) => track.stop());
    throw error;
  }
}

function cleanupWebRTCAudioSession(session: WebRTCAudioSession | null) {
  if (!session) {
    return;
  }

  try {
    session.dc?.close();
  } catch {}
  try {
    session.pc.close();
  } catch {}
  session.stopOutputMeter?.();
  session.micStream?.getTracks().forEach((track) => track.stop());
  cleanupRemoteAudio(session.audio);
}

class OpenAIRealtimeConnection implements RealtimeProviderAdapter {
  readonly provider = "openai" as const;

  private session: WebRTCAudioSession | null = null;
  private audioContext: AudioContext | null = null;
  private stopMicMeter?: () => void;
  private isAgentSpeaking = false;
  private isOutputPlaying = false;
  private isResponseActive = false;
  private interrupted = false;
  private speechStartedAt: number | null = null;
  private lastMicSample = -Infinity;
  private generation = 0;
  private autoAdvanceTimer: number | null = null;
  private hasVisitorQuestion = false;
  private walkthroughStarted = false;
  private readonly toolPacing = new WebRTCToolPacing();

  constructor(private readonly context: AdapterContext) {}

  async connect(): Promise<void> {
    this.cleanup();
    const generation = this.generation;
    const isCurrent = () => this.generation === generation;
    const context = guardContext(this.context, isCurrent);
    try {
      context.onStatus("connecting");
      if (!isCurrent()) return;
      this.audioContext = openAudioContext();
      const sessionConfig = await requestRealtimeSession({
        provider: "openai",
        demoSlug: this.context.demoSlug,
        instructions: this.context.instructions,
      });

      if (!isCurrent()) return;
      if (!sessionConfig.clientSecret) {
        throw new Error("OpenAI session did not include a client secret.");
      }

      const microphone = await getMicrophoneTrack();
      if (!isCurrent()) {
        microphone?.stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const { pc, dc, micTrack } = this.session = createWebRTCAudioSession(
        undefined, microphone, isCurrent, this.audioContext, context.onAudioLevel
      );
      if (!dc) throw new Error("Could not create the realtime data channel.");
      if (this.audioContext && microphone) {
        this.stopMicMeter = observeStream(this.audioContext, microphone.stream, (analyser) =>
          observeRms(analyser, (rms, now) => this.checkInterruption(rms, now, microphone.track, dc, context)));
      }
      dc.onmessage = (message) => {
        if (isCurrent()) void this.handleDataChannelMessage(message, dc, context, isCurrent);
      };
      dc.onopen = () => {
        if (!isCurrent()) return;
        context.onStatus("connected", micTrack ? undefined : "Connected without microphone access; text input is available.");
        if (!isCurrent()) return;
        sendInitialOaiResponse(dc, sagaClientInstructions(context.demoSlug));
      };
      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (isCurrent() && (state === "failed" || state === "disconnected")) {
          this.cleanup();
          this.context.onStatus("error", `WebRTC connection ${state}.`);
        }
      };

      const offer = await pc.createOffer();
      if (!isCurrent()) return;
      await pc.setLocalDescription(offer);
      if (!isCurrent()) return;
      await waitForIceGathering(pc);
      if (!isCurrent()) return;

      const sdp = pc.localDescription?.sdp;
      if (!sdp) {
        throw new Error("Could not create a WebRTC SDP offer.");
      }

      const response = await fetch("https://api.openai.com/v1/realtime/calls", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${sessionConfig.clientSecret}`,
          "Content-Type": "application/sdp",
        },
        body: sdp,
      });

      if (!isCurrent()) return;
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 240);
        if (!isCurrent()) return;
        throw new Error(`OpenAI WebRTC negotiation failed with HTTP ${response.status}: ${detail}`);
      }

      const answer = await response.text();
      if (!isCurrent()) return;
      await pc.setRemoteDescription({ type: "answer", sdp: answer });
    } catch (error) {
      if (!isCurrent()) return;
      this.cleanup();
      throw error;
    }
  }

  private checkInterruption(rms: number, now: number, track: MediaStreamTrack, dc: RTCDataChannel, context: AdapterContext) {
    if (now - this.lastMicSample > 100) this.speechStartedAt = null;
    this.lastMicSample = now;
    if (this.interrupted || (!this.isAgentSpeaking && !this.isOutputPlaying) || !track.enabled || track.muted || rms <= 0.045) {
      this.speechStartedAt = null;
      return;
    }
    this.speechStartedAt ??= now;
    if (now - this.speechStartedAt < 1200 || dc.readyState !== "open") return;

    if (this.autoAdvanceTimer) {
      window.clearTimeout(this.autoAdvanceTimer);
      this.autoAdvanceTimer = null;
    }
    if (this.isResponseActive || this.isAgentSpeaking) sendJson(dc, { type: "response.cancel" });
    // Playback can outlast response.done, so clear queued audio even if generation ended.
    sendJson(dc, { type: "output_audio_buffer.clear" });
    this.interrupted = true;
    this.speechStartedAt = null;
    context.onStatus("connected", "Interrupted by visitor");
  }

  private async handleDataChannelMessage(
    message: MessageEvent<string>,
    dc: RTCDataChannel,
    context: AdapterContext,
    isCurrent: () => boolean
  ) {
    const event = parseEventData(message.data);
    if (!event) {
      return;
    }

    if (event.type === "response.created") {
      this.isResponseActive = true;
      this.interrupted = false;
    } else if (event.type === "response.audio.delta" || event.type === "response.output_audio.delta") {
      this.isAgentSpeaking = true;
    } else if (event.type === "output_audio_buffer.started") {
      this.isOutputPlaying = true;
    } else if (event.type === "response.done") {
      this.isResponseActive = false;
      this.isAgentSpeaking = false;
      if (!this.isOutputPlaying) this.speechStartedAt = null;
    } else if (event.type === "output_audio_buffer.stopped" || event.type === "output_audio_buffer.cleared") {
      this.isAgentSpeaking = false;
      this.isOutputPlaying = false;
      this.speechStartedAt = null;
      if (
        event.type === "output_audio_buffer.stopped" &&
        this.walkthroughStarted &&
        !this.interrupted &&
        !this.isResponseActive &&
        !context.tourController?.getState().completed &&
        !context.tourController?.getState().interrupted
      ) {
        if (this.autoAdvanceTimer) window.clearTimeout(this.autoAdvanceTimer);
        this.autoAdvanceTimer = window.setTimeout(() => {
          this.autoAdvanceTimer = null;
          if (!isCurrent() || this.interrupted || this.isResponseActive || dc.readyState !== "open") return;
          if (context.tourController?.getState().interrupted) return;
          const step = context.tourController?.getState().activeStepId;
          if (!step) return;
          const stepPrompt = step === "draft-mode"
            ? "Silently highlight publish-live-btn first. Explain draft-only mode after the result."
            : step === "auto-draft"
              ? "Call click on auto-draft-switch now. Wait for the observed on state before moving on."
              : context.bridge.get_screen_state().screenId !== "preview"
                ? "Navigate to preview to inspect the inbox."
                : "Silently highlight preview-external-row first. After the result, explain the approval guardrail and wrap up.";
          sendJson(dc, {
            type: "response.create",
            response: { instructions: stepPrompt },
          });
        }, 450);
      }
    } else if (event.type === "error" && this.interrupted &&
      (event.error as { code?: string } | null)?.code === "response_cancel_not_active") {
      // Generation can finish between the mic sample and the server receiving cancel.
      return;
    }

    this.toolPacing.observe(event.type);
    if (event.type === "conversation.item.input_audio_transcription.completed") {
      const spoken = stringValue(event.transcript);
      if (spoken && spoken.split(/\s+/).length >= 2 && spoken.length >= 6) {
        this.hasVisitorQuestion = true;
      }
    }
    handleOaiTranscriptEvent(event, context);
    handleOaiErrorEvent(event, context);

    if (isCurrent() && event.type === "response.function_call_arguments.done") {
      const fnName = stringValue(event.name);
      if (fnName === "highlight" || fnName === "click" || fnName === "navigate") {
        this.walkthroughStarted = true;
      }
      await handleOaiFunctionCall(
        event,
        dc,
        context,
        isCurrent,
        this.toolPacing,
        this.walkthroughStarted && this.hasVisitorQuestion
      );
    }
  }

  private cleanup(): void {
    this.generation++;
    if (this.autoAdvanceTimer) {
      window.clearTimeout(this.autoAdvanceTimer);
      this.autoAdvanceTimer = null;
    }
    this.hasVisitorQuestion = false;
    this.walkthroughStarted = false;
    this.toolPacing.reset();
    this.stopMicMeter?.();
    this.stopMicMeter = undefined;
    this.isAgentSpeaking = false;
    this.isOutputPlaying = false;
    this.isResponseActive = false;
    this.interrupted = false;
    this.speechStartedAt = null;
    this.lastMicSample = -Infinity;
    cleanupWebRTCAudioSession(this.session);
    this.session = null;
    void this.audioContext?.close().catch(() => undefined);
    this.audioContext = null;
    this.context.onAudioLevel?.(0);
  }

  disconnect(): void {
    this.cleanup();
    this.context.onStatus("disconnected");
  }

  setMuted(muted: boolean): void {
    if (this.session?.micTrack) {
      this.session.micTrack.enabled = !muted;
      this.speechStartedAt = null;
    }
  }

  sendTextMessage(text: string): void {
    if (!text.trim()) {
      return;
    }
    this.hasVisitorQuestion = true;
    if (this.autoAdvanceTimer) {
      window.clearTimeout(this.autoAdvanceTimer);
      this.autoAdvanceTimer = null;
    }
    if (!sendOaiTextMessage(this.session?.dc, text)) {
      throw new Error("OpenAI realtime session is not connected.");
    }
  }
}

class InworldRealtimeConnection implements RealtimeProviderAdapter {
  readonly provider = "inworld" as const;

  private session: WebRTCAudioSession | null = null;
  private audioContext: AudioContext | null = null;
  private generation = 0;
  private autoAdvanceTimer: number | null = null;
  private hasVisitorQuestion = false;
  private walkthroughStarted = false;
  private readonly toolPacing = new WebRTCToolPacing();

  constructor(private readonly context: AdapterContext) {}

  private realtimeSessionConfig() {
    return {
      type: "realtime",
      model: "openai/gpt-4o-mini",
      instructions: sagaClientInstructions(this.context.demoSlug, this.context.instructions),
      output_modalities: ["audio", "text"],
      audio: {
        input: {
          turn_detection: {
            type: "semantic_vad",
            eagerness: "low",
            create_response: true,
            interrupt_response: true,
          },
        },
        output: {
          voice: "Clive",
        },
      },
      tools: SAGA_TOOL_DEFINITIONS,
      tool_choice: "auto",
      providerData: {
        auto_tool_response: false,
      },
    };
  }

  async connect(): Promise<void> {
    this.cleanup();
    const generation = this.generation;
    const isCurrent = () => this.generation === generation;
    const context = guardContext(this.context, isCurrent);
    try {
      context.onStatus("connecting");
      if (!isCurrent()) return;
      if (context.onAudioLevel) this.audioContext = openAudioContext();
      const sessionConfig = await requestRealtimeSession({
        provider: "inworld",
        demoSlug: this.context.demoSlug,
        instructions: this.context.instructions,
      });

      if (!isCurrent()) return;
      if (!sessionConfig.sessionToken || !sessionConfig.endpoint) {
        throw new Error("Inworld session did not include a session token and realtime endpoint.");
      }

      const microphone = await getMicrophoneTrack();
      if (!isCurrent()) {
        microphone?.stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const { pc, dc, micTrack } = this.session = createWebRTCAudioSession(
        sessionConfig.iceServers, microphone, isCurrent, this.audioContext, context.onAudioLevel
      );
      if (!dc) throw new Error("Could not create the realtime data channel.");
      dc.onmessage = (message) => {
        if (isCurrent()) void this.handleDataChannelMessage(message, dc, context, isCurrent);
      };
      dc.onopen = () => {
        if (!isCurrent()) return;
        context.onStatus("connected", micTrack ? undefined : "Connected without microphone access; text input is available.");
        if (!isCurrent()) return;
        sendJson(dc, {
          type: "session.update",
          session: this.realtimeSessionConfig(),
        });
        sendInitialOaiResponse(dc, sagaClientInstructions(context.demoSlug, context.instructions));
      };
      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (isCurrent() && (state === "failed" || state === "disconnected")) {
          this.cleanup();
          this.context.onStatus("error", `WebRTC connection ${state}.`);
        }
      };

      const offer = await pc.createOffer();
      if (!isCurrent()) return;
      await pc.setLocalDescription(offer);
      if (!isCurrent()) return;
      await waitForIceGathering(pc);
      if (!isCurrent()) return;

      const sdp = pc.localDescription?.sdp;
      if (!sdp) {
        throw new Error("Could not create a WebRTC SDP offer.");
      }

      const response = await fetch(sessionConfig.endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${sessionConfig.sessionToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sdp,
          session: this.realtimeSessionConfig(),
        }),
      });

      if (!isCurrent()) return;
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 240);
        if (!isCurrent()) return;
        throw new Error(`Inworld WebRTC negotiation failed with HTTP ${response.status}: ${detail}`);
      }

      const data = (await response.json()) as { sdp?: string };
      if (!isCurrent()) return;
      if (!data.sdp) {
        throw new Error("Inworld WebRTC negotiation did not return an SDP answer.");
      }

      await pc.setRemoteDescription({ type: "answer", sdp: data.sdp });
    } catch (error) {
      if (!isCurrent()) return;
      this.cleanup();
      throw error;
    }
  }

  private async handleDataChannelMessage(
    message: MessageEvent<string>,
    dc: RTCDataChannel,
    context: AdapterContext,
    isCurrent: () => boolean
  ) {
    const event = parseEventData(message.data);
    if (!event) {
      return;
    }

    this.toolPacing.observe(event.type);
    if (event.type === "conversation.item.input_audio_transcription.completed") {
      const spoken = stringValue(event.transcript);
      if (spoken && spoken.split(/\s+/).length >= 2 && spoken.length >= 6) {
        this.hasVisitorQuestion = true;
      }
    }
    handleOaiTranscriptEvent(event, context);
    handleOaiErrorEvent(event, context);

    if (isCurrent() && event.type === "response.function_call_arguments.done") {
      const fnName = stringValue(event.name);
      if (fnName === "highlight" || fnName === "click" || fnName === "navigate") {
        this.walkthroughStarted = true;
      }
      await handleOaiFunctionCall(
        event,
        dc,
        context,
        isCurrent,
        this.toolPacing,
        this.walkthroughStarted && this.hasVisitorQuestion
      );
    }
  }

  private cleanup(): void {
    this.generation++;
    if (this.autoAdvanceTimer) {
      window.clearTimeout(this.autoAdvanceTimer);
      this.autoAdvanceTimer = null;
    }
    this.hasVisitorQuestion = false;
    this.walkthroughStarted = false;
    this.toolPacing.reset();
    cleanupWebRTCAudioSession(this.session);
    this.session = null;
    void this.audioContext?.close().catch(() => undefined);
    this.audioContext = null;
    this.context.onAudioLevel?.(0);
  }

  disconnect(): void {
    this.cleanup();
    this.context.onStatus("disconnected");
  }

  setMuted(muted: boolean): void {
    if (this.session?.micTrack) {
      this.session.micTrack.enabled = !muted;
    }
  }

  sendTextMessage(text: string): void {
    if (!text.trim()) {
      return;
    }
    if (!sendOaiTextMessage(this.session?.dc, text)) {
      throw new Error("Inworld realtime session is not connected.");
    }
  }
}

function pcmSampleRate(format: unknown): number | null {
  if (typeof format !== "string" || !format.startsWith("pcm_")) {
    return null;
  }
  const rate = Number(format.slice(4));
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;

  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }

  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}

function floatToPcm16(input: Float32Array): ArrayBuffer {
  const buffer = new ArrayBuffer(input.length * 2);
  const view = new DataView(buffer);

  for (let index = 0; index < input.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, input[index]));
    view.setInt16(index * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }

  return buffer;
}

type PcmCapture = {
  setMuted(muted: boolean): void;
  stop(): void;
};

function startPcmCapture(
  stream: MediaStream,
  onChunk: (base64Pcm: string) => void
): PcmCapture {
  let audioContext: AudioContext | undefined;
  let processor: ScriptProcessorNode | undefined;
  let muted = false;
  let stopped = false;
  const stop = () => {
    stopped = true;
    stream.getTracks().forEach((track) => track.stop());
    if (processor) processor.onaudioprocess = null;
    void audioContext?.close().catch(() => undefined);
  };

  try {
    audioContext = new AudioContext({ sampleRate: 16_000 });
    const source = audioContext.createMediaStreamSource(stream);
    processor = audioContext.createScriptProcessor(4096, 1, 1);
    const silence = audioContext.createGain();

    silence.gain.value = 0;
    processor.onaudioprocess = (event) => {
      if (muted || stopped) return;
      const pcm = floatToPcm16(event.inputBuffer.getChannelData(0));
      onChunk(arrayBufferToBase64(pcm));
    };
    source.connect(processor);
    processor.connect(silence);
    silence.connect(audioContext.destination);

    return {
      setMuted(nextMuted) {
        muted = nextMuted;
      },
      stop,
    };
  } catch (error) {
    stop();
    throw error;
  }
}

class PcmPlayer {
  private audioContext: AudioContext | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  private stopOutputMeter?: () => void;
  private nextStartTime = 0;

  constructor(private readonly onAudioLevel?: (level: number) => void) {}

  prime() {
    this.audioContext ??= openAudioContext();
  }

  enqueueBase64(base64Pcm: string, sampleRate = 16_000) {
    if (!base64Pcm) {
      return;
    }

    if (!this.audioContext || this.audioContext.state === "closed") {
      this.audioContext = new AudioContext({ sampleRate });
      this.nextStartTime = 0;
    }

    if (!this.outputAnalyser && this.onAudioLevel) {
      const analyser = this.audioContext.createAnalyser();
      analyser.connect(this.audioContext.destination);
      this.outputAnalyser = analyser;
      this.stopOutputMeter = observeOutputLevel(analyser, this.onAudioLevel);
    }

    const bytes = base64ToArrayBuffer(base64Pcm);
    const pcm = new Int16Array(bytes);
    const samples = new Float32Array(pcm.length);

    for (let index = 0; index < pcm.length; index += 1) {
      samples[index] = pcm[index] / 0x8000;
    }

    const audioBuffer = this.audioContext.createBuffer(1, samples.length, sampleRate);
    audioBuffer.copyToChannel(samples, 0);
    const source = this.audioContext.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.outputAnalyser ?? this.audioContext.destination);

    const startTime = Math.max(this.audioContext.currentTime, this.nextStartTime);
    source.start(startTime);
    this.nextStartTime = startTime + audioBuffer.duration;
  }

  close() {
    this.stopOutputMeter?.();
    this.stopOutputMeter = undefined;
    this.outputAnalyser = null;
    if (this.audioContext && this.audioContext.state !== "closed") {
      void this.audioContext.close().catch(() => undefined);
    }
    this.audioContext = null;
    this.nextStartTime = 0;
  }
}

class ElevenLabsRealtimeConnection implements RealtimeProviderAdapter {
  readonly provider = "elevenlabs" as const;

  private ws: WebSocket | null = null;
  private capture: PcmCapture | null = null;
  private readonly player: PcmPlayer;
  private outputSampleRate = 16_000;
  private generation = 0;
  private cancelOpen: (() => void) | null = null;

  constructor(private readonly context: AdapterContext) {
    this.player = new PcmPlayer(context.onAudioLevel);
  }

  async connect(): Promise<void> {
    this.cleanup();
    const generation = this.generation;
    const isCurrent = () => this.generation === generation;
    const context = guardContext(this.context, isCurrent);
    const fail = (error: unknown) => {
      if (!isCurrent()) return;
      this.cleanup();
      this.context.onStatus("error", errorDetail(error));
    };

    try {
      context.onStatus("connecting");
      if (!isCurrent()) return;
      this.player.prime();
      const session = await requestRealtimeSession({
        provider: "elevenlabs",
        demoSlug: this.context.demoSlug,
        instructions: this.context.instructions,
      });
      if (!isCurrent()) return;
      const url = session.signedUrl;
      if (!url) {
        throw new Error("ElevenLabs session did not include a signed websocket URL.");
      }

      const ws = this.ws = new WebSocket(url);
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          finish(new Error("Timed out connecting to ElevenLabs realtime websocket."));
        }, 8_000);
        const finish = (error?: Error) => {
          window.clearTimeout(timer);
          this.cancelOpen = null;
          if (error) reject(error);
          else resolve();
        };
        this.cancelOpen = () => finish();
        const terminal = (message: string) => {
          if (!isCurrent()) return;
          const error = new Error(message);
          if (this.cancelOpen) finish(error);
          else fail(error);
        };
        ws.onerror = () => terminal("ElevenLabs realtime websocket error.");
        ws.onclose = (event) => terminal(`ElevenLabs realtime websocket closed (${event.code}).`);
        ws.onopen = () => {
          if (isCurrent() && this.cancelOpen) finish();
        };
        ws.onmessage = (message) => {
          if (isCurrent()) void this.handleSocketMessage(message, ws, context, isCurrent).catch(fail);
        };
      });
      if (!isCurrent()) return;

      ws.send(JSON.stringify({
        type: "conversation_initiation_client_data",
      }));

      context.onStatus("connected");
      if (!isCurrent()) return;
      void getMicrophoneTrack().then((microphone) => {
        if (!isCurrent()) {
          microphone?.stream.getTracks().forEach((track) => track.stop());
          return;
        }
        if (!microphone) {
          context.onStatus("connected", "Connected without microphone access; text input is available.");
          return;
        }
        this.capture = startPcmCapture(microphone.stream, (base64Pcm) => {
          if (isCurrent() && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ user_audio_chunk: base64Pcm }));
          }
        });
      }).catch(fail);
    } catch (error) {
      if (!isCurrent()) return;
      this.cleanup();
      throw error;
    }
  }

  private async handleSocketMessage(
    message: MessageEvent<string>,
    ws: WebSocket,
    context: AdapterContext,
    isCurrent: () => boolean
  ) {
    const event = parseEventData(message.data);
    if (!event) {
      return;
    }

    if (event.type === "ping") {
      const pingEvent = typeof event.ping_event === "object" && event.ping_event !== null
        ? (event.ping_event as Record<string, unknown>)
        : {};
      ws.send(JSON.stringify({
        type: "pong",
        event_id: pingEvent.event_id ?? event.event_id,
      }));
      return;
    }

    if (event.type === "conversation_initiation_metadata") {
      const metadata = typeof event.conversation_initiation_metadata_event === "object" && event.conversation_initiation_metadata_event !== null
        ? (event.conversation_initiation_metadata_event as Record<string, unknown>)
        : {};
      this.outputSampleRate = pcmSampleRate(metadata.agent_output_audio_format) ?? this.outputSampleRate;
      return;
    }

    if (event.type === "user_transcript") {
      const transcriptEvent = typeof event.user_transcription_event === "object" && event.user_transcription_event !== null
        ? (event.user_transcription_event as Record<string, unknown>)
        : {};
      const text = stringValue(transcriptEvent.user_transcript);
      if (text) {
        context.onTranscript({ role: "user", text, final: true });
      }
      return;
    }

    if (event.type === "agent_response") {
      const responseEvent = typeof event.agent_response_event === "object" && event.agent_response_event !== null
        ? (event.agent_response_event as Record<string, unknown>)
        : {};
      const text = stringValue(responseEvent.agent_response);
      if (text) {
        context.onTranscript({ role: "agent", text, final: true });
      }
      return;
    }

    if (event.type === "audio") {
      const audioEvent = typeof event.audio_event === "object" && event.audio_event !== null
        ? (event.audio_event as Record<string, unknown>)
        : {};
      const audio = stringValue(audioEvent.audio_base_64);
      if (audio) {
        this.player.enqueueBase64(audio, this.outputSampleRate);
      }
      return;
    }

    if (event.type === "client_tool_call") {
      const toolCall = typeof event.client_tool_call === "object" && event.client_tool_call !== null
        ? (event.client_tool_call as Record<string, unknown>)
        : {};
      const name = stringValue(toolCall.tool_name);
      const toolCallId = stringValue(toolCall.tool_call_id) ?? stringValue(
        typeof toolCall.parameters === "object" && toolCall.parameters !== null
          ? (toolCall.parameters as Record<string, unknown>).tool_call_id
          : undefined
      );
      const parameters = typeof toolCall.parameters === "object" && toolCall.parameters !== null
        ? (toolCall.parameters as Record<string, unknown>)
        : {};

      if (!name || !toolCallId) {
        return;
      }

      const result = await executeSagaTool(context, {
        name,
        arguments: parameters,
        callId: toolCallId,
      }, isCurrent);
      if (!isCurrent() || ws.readyState !== WebSocket.OPEN) return;

      ws.send(JSON.stringify({
        type: "client_tool_result",
        tool_call_id: toolCallId,
        result: JSON.stringify(result),
        is_error: isActionResult(result) ? !result.ok : false,
      }));
      return;
    }

    if (event.type === "error") {
      const messageText = stringValue(event.message) ?? "ElevenLabs realtime session error.";
      context.onStatus("error", messageText);
      context.onTranscript({ role: "system", text: messageText, final: true });
    }
  }

  private cleanup(): void {
    this.generation++;
    this.cancelOpen?.();
    this.capture?.stop();
    this.capture = null;
    this.player.close();
    this.outputSampleRate = 16_000;

    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.context.onAudioLevel?.(0);
  }

  disconnect(): void {
    this.cleanup();
    this.context.onStatus("disconnected");
  }

  setMuted(muted: boolean): void {
    this.capture?.setMuted(muted);
  }

  sendTextMessage(text: string): void {
    if (!text.trim()) {
      return;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error("ElevenLabs realtime session is not connected.");
    }
    this.ws.send(JSON.stringify({ type: "user_message", text }));
  }
}

function createAdapter(provider: SagaVoiceProvider, context: AdapterContext): RealtimeProviderAdapter {
  if (provider === "openai") {
    return new OpenAIRealtimeConnection(context);
  }
  if (provider === "elevenlabs") {
    return new ElevenLabsRealtimeConnection(context);
  }
  return new InworldRealtimeConnection(context);
}

export class SagaRealtimeClient {
  private adapter: RealtimeProviderAdapter | null = null;

  async connect(options: SagaRealtimeConnectOptions): Promise<void> {
    const previous = this.adapter;
    const adapter = createAdapter(options.provider, normalizeContext(options));
    this.adapter = adapter;
    previous?.disconnect();
    if (this.adapter !== adapter) return;

    try {
      await adapter.connect();
    } catch (error) {
      if (this.adapter !== adapter) return;
      this.adapter = null;
      options.onStatus?.("error", errorDetail(error));
      throw error;
    }
  }

  disconnect(): void {
    const adapter = this.adapter;
    this.adapter = null;
    adapter?.disconnect();
  }

  setMuted(muted: boolean): void {
    this.adapter?.setMuted(muted);
  }

  sendTextMessage(text: string): void {
    if (!this.adapter) {
      throw new Error("No realtime voice session is connected.");
    }
    this.adapter.sendTextMessage(text);
  }
}
