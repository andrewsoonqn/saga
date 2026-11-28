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
  };
}

function sagaClientInstructions(demoSlug?: string, customInstructions?: string): string {
  return [
    "You are Saga, a live voice product demo guide embedded beside a real product UI.",
    demoSlug ? `The current demo is: ${demoSlug}.` : "The current demo is a controlled product feature preview.",
    "Use the available UI tools to show answers in the interface. Never claim a click, navigation, highlight, publish, or approval unless the observed tool result has ok=true.",
    "Always wait for tool results before confirming them. If a tool returns ok=false, report that exact failure.",
    "If the visitor interrupts the walkthrough with a question, call start_detour, answer the detour, then offer to continue and call resume_tour only when accepted.",
    "Respect human approval refusals for publishing or irreversible actions.",
    "Available UI tools: get_screen_state, navigate, highlight, click, start_detour, resume_tour.",
    "When the session starts, greet the visitor briefly and begin the guided walkthrough by inspecting the screen state.",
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
  call: SagaToolCall
): Promise<SagaToolResult> {
  context.onToolEvent({ name: call.name, status: "started" });

  try {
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
    return track ? { stream, track } : null;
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

function sendInitialOaiResponse(dc: RTCDataChannel | null | undefined) {
  sendJson(dc, {
    type: "response.create",
    response: {
      instructions:
        "Greet the visitor briefly, then begin the guided walkthrough. Inspect the current screen with get_screen_state before your first UI action.",
    },
  });
}

async function handleOaiFunctionCall(
  event: Record<string, unknown>,
  dc: RTCDataChannel | null | undefined,
  context: AdapterContext
) {
  const name = stringValue(event.name);
  const callId = stringValue(event.call_id);

  if (!name || !callId) {
    return;
  }

  const result = await executeSagaTool(context, {
    name,
    arguments: typeof event.arguments === "string" ? event.arguments : {},
    callId,
  });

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

type WebRTCAudioSession = {
  pc: RTCPeerConnection;
  dc: RTCDataChannel;
  audio: HTMLAudioElement;
  micStream: MediaStream | null;
  micTrack: MediaStreamTrack | null;
};

async function createWebRTCAudioSession(
  iceServers: RTCIceServer[] | undefined,
  onDataChannelMessage: (event: MessageEvent<string>) => void,
  onDataChannelOpen: () => void,
  onConnectionStateChange: (state: RTCPeerConnectionState) => void
): Promise<WebRTCAudioSession> {
  const pc = new RTCPeerConnection(iceServers?.length ? { iceServers } : undefined);
  const audio = createRemoteAudioElement();
  const microphone = await getMicrophoneTrack();

  pc.ontrack = (event) => {
    audio.srcObject = event.streams[0] ?? null;
    void audio.play().catch(() => undefined);
  };

  pc.onconnectionstatechange = () => onConnectionStateChange(pc.connectionState);

  if (microphone) {
    pc.addTrack(microphone.track, microphone.stream);
  } else {
    pc.addTransceiver("audio", { direction: "recvonly" });
  }

  const dc = pc.createDataChannel("oai-events");
  dc.onmessage = onDataChannelMessage;
  dc.onopen = onDataChannelOpen;

  return {
    pc,
    dc,
    audio,
    micStream: microphone?.stream ?? null,
    micTrack: microphone?.track ?? null,
  };
}

function cleanupWebRTCAudioSession(session: WebRTCAudioSession | null) {
  if (!session) {
    return;
  }

  try {
    session.dc.close();
  } catch {}
  try {
    session.pc.close();
  } catch {}
  session.micStream?.getTracks().forEach((track) => track.stop());
  cleanupRemoteAudio(session.audio);
}

class OpenAIRealtimeConnection implements RealtimeProviderAdapter {
  readonly provider = "openai" as const;

  private session: WebRTCAudioSession | null = null;
  private disconnected = false;

  constructor(private readonly context: AdapterContext) {}

  async connect(): Promise<void> {
    this.disconnected = false;
    this.context.onStatus("connecting");
    const sessionConfig = await requestRealtimeSession({
      provider: "openai",
      demoSlug: this.context.demoSlug,
      instructions: this.context.instructions,
    });

    if (!sessionConfig.clientSecret) {
      throw new Error("OpenAI session did not include a client secret.");
    }

    this.session = await createWebRTCAudioSession(
      undefined,
      (message) => void this.handleDataChannelMessage(message),
      () => {
        this.context.onStatus("connected", this.session?.micTrack ? undefined : "Connected without microphone access; text input is available.");
        sendInitialOaiResponse(this.session?.dc);
      },
      (state) => {
        if (!this.disconnected && (state === "failed" || state === "disconnected")) {
          this.context.onStatus("error", `WebRTC connection ${state}.`);
        }
      }
    );

    const offer = await this.session.pc.createOffer();
    await this.session.pc.setLocalDescription(offer);
    await waitForIceGathering(this.session.pc);

    const sdp = this.session.pc.localDescription?.sdp;
    if (!sdp) {
      throw new Error("Could not create a WebRTC SDP offer.");
    }

    const model = encodeURIComponent(sessionConfig.model ?? "gpt-4o-realtime-preview");
    const response = await fetch(`https://api.openai.com/v1/realtime?model=${model}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${sessionConfig.clientSecret}`,
        "Content-Type": "application/sdp",
      },
      body: sdp,
    });

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 240);
      throw new Error(`OpenAI WebRTC negotiation failed with HTTP ${response.status}: ${detail}`);
    }

    await this.session.pc.setRemoteDescription({ type: "answer", sdp: await response.text() });
  }

  private async handleDataChannelMessage(message: MessageEvent<string>) {
    const event = parseEventData(message.data);
    if (!event) {
      return;
    }

    handleOaiTranscriptEvent(event, this.context);
    handleOaiErrorEvent(event, this.context);

    if (event.type === "response.function_call_arguments.done") {
      await handleOaiFunctionCall(event, this.session?.dc, this.context);
    }
  }

  disconnect(): void {
    this.disconnected = true;
    cleanupWebRTCAudioSession(this.session);
    this.session = null;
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
      throw new Error("OpenAI realtime session is not connected.");
    }
  }
}

class InworldRealtimeConnection implements RealtimeProviderAdapter {
  readonly provider = "inworld" as const;

  private session: WebRTCAudioSession | null = null;
  private disconnected = false;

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
    this.disconnected = false;
    this.context.onStatus("connecting");
    const sessionConfig = await requestRealtimeSession({
      provider: "inworld",
      demoSlug: this.context.demoSlug,
      instructions: this.context.instructions,
    });

    if (!sessionConfig.sessionToken || !sessionConfig.endpoint) {
      throw new Error("Inworld session did not include a session token and realtime endpoint.");
    }

    this.session = await createWebRTCAudioSession(
      sessionConfig.iceServers,
      (message) => void this.handleDataChannelMessage(message),
      () => {
        this.context.onStatus("connected", this.session?.micTrack ? undefined : "Connected without microphone access; text input is available.");
        sendJson(this.session?.dc, {
          type: "session.update",
          session: this.realtimeSessionConfig(),
        });
        sendInitialOaiResponse(this.session?.dc);
      },
      (state) => {
        if (!this.disconnected && (state === "failed" || state === "disconnected")) {
          this.context.onStatus("error", `WebRTC connection ${state}.`);
        }
      }
    );

    const offer = await this.session.pc.createOffer();
    await this.session.pc.setLocalDescription(offer);
    await waitForIceGathering(this.session.pc);

    const sdp = this.session.pc.localDescription?.sdp;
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

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 240);
      throw new Error(`Inworld WebRTC negotiation failed with HTTP ${response.status}: ${detail}`);
    }

    const data = (await response.json()) as { sdp?: string };
    if (!data.sdp) {
      throw new Error("Inworld WebRTC negotiation did not return an SDP answer.");
    }

    await this.session.pc.setRemoteDescription({ type: "answer", sdp: data.sdp });
  }

  private async handleDataChannelMessage(message: MessageEvent<string>) {
    const event = parseEventData(message.data);
    if (!event) {
      return;
    }

    handleOaiTranscriptEvent(event, this.context);
    handleOaiErrorEvent(event, this.context);

    if (event.type === "response.function_call_arguments.done") {
      await handleOaiFunctionCall(event, this.session?.dc, this.context);
    }
  }

  disconnect(): void {
    this.disconnected = true;
    cleanupWebRTCAudioSession(this.session);
    this.session = null;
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

async function startPcmCapture(onChunk: (base64Pcm: string) => void): Promise<PcmCapture | null> {
  if (!navigator.mediaDevices?.getUserMedia) {
    return null;
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch {
    return null;
  }

  const audioContext = new AudioContext({ sampleRate: 16_000 });
  const source = audioContext.createMediaStreamSource(stream);
  const processor = audioContext.createScriptProcessor(4096, 1, 1);
  const silence = audioContext.createGain();
  let muted = false;
  let stopped = false;

  silence.gain.value = 0;
  processor.onaudioprocess = (event) => {
    if (muted || stopped) {
      return;
    }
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
    stop() {
      stopped = true;
      processor.onaudioprocess = null;
      source.disconnect();
      processor.disconnect();
      silence.disconnect();
      stream.getTracks().forEach((track) => track.stop());
      void audioContext.close().catch(() => undefined);
    },
  };
}

class PcmPlayer {
  private audioContext: AudioContext | null = null;
  private nextStartTime = 0;

  enqueueBase64(base64Pcm: string, sampleRate = 16_000) {
    if (!base64Pcm) {
      return;
    }

    if (!this.audioContext || this.audioContext.state === "closed") {
      this.audioContext = new AudioContext({ sampleRate });
      this.nextStartTime = 0;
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
    source.connect(this.audioContext.destination);

    const startTime = Math.max(this.audioContext.currentTime, this.nextStartTime);
    source.start(startTime);
    this.nextStartTime = startTime + audioBuffer.duration;
  }

  close() {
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
  private player = new PcmPlayer();
  private outputSampleRate = 16_000;
  private intentionallyClosed = false;

  constructor(private readonly context: AdapterContext) {}

  async connect(): Promise<void> {
    this.intentionallyClosed = false;
    this.context.onStatus("connecting");

    const session = await requestRealtimeSession({
      provider: "elevenlabs",
      demoSlug: this.context.demoSlug,
      instructions: this.context.instructions,
    });

    if (!session.signedUrl) {
      throw new Error("ElevenLabs session did not include a signed websocket URL.");
    }

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(session.signedUrl as string);
      this.ws = ws;
      let settled = false;

      const connectTimer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error("Timed out connecting to ElevenLabs realtime websocket."));
          ws.close();
        }
      }, 8_000);

      ws.onopen = () => {
        ws.send(JSON.stringify({
          type: "conversation_initiation_client_data",
          conversation_config_override: {
            agent: {
              prompt: {
                prompt: sagaClientInstructions(this.context.demoSlug, this.context.instructions),
              },
              first_message: "Hi, I'm Saga. I'll walk you through the live product interface.",
            },
          },
          dynamic_variables: {
            demo_slug: this.context.demoSlug ?? "",
          },
        }));

        if (!settled) {
          settled = true;
          window.clearTimeout(connectTimer);
          this.context.onStatus("connected");
          resolve();
        }

        void startPcmCapture((base64Pcm) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ user_audio_chunk: base64Pcm }));
          }
        }).then((capture) => {
          if (this.intentionallyClosed) {
            capture?.stop();
            return;
          }
          this.capture = capture;
          if (!capture) {
            this.context.onStatus("connected", "Connected without microphone access; text input is available.");
          }
        }).catch(() => {
          this.context.onStatus("connected", "Connected without microphone access; text input is available.");
        });
      };

      ws.onmessage = (message) => {
        void this.handleSocketMessage(message);
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(connectTimer);
          reject(new Error("Could not connect to ElevenLabs realtime websocket."));
        } else {
          this.context.onStatus("error", "ElevenLabs realtime websocket error.");
        }
      };

      ws.onclose = (event) => {
        window.clearTimeout(connectTimer);
        if (!settled) {
          settled = true;
          reject(new Error(`ElevenLabs realtime websocket closed before connecting (${event.code}).`));
          return;
        }
        if (!this.intentionallyClosed) {
          this.context.onStatus("error", `ElevenLabs realtime websocket closed (${event.code}).`);
        }
      };
    });
  }

  private async handleSocketMessage(message: MessageEvent<string>) {
    const event = parseEventData(message.data);
    if (!event) {
      return;
    }

    if (event.type === "ping") {
      const pingEvent = typeof event.ping_event === "object" && event.ping_event !== null
        ? (event.ping_event as Record<string, unknown>)
        : {};
      this.ws?.send(JSON.stringify({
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
        this.context.onTranscript({ role: "user", text, final: true });
      }
      return;
    }

    if (event.type === "agent_response") {
      const responseEvent = typeof event.agent_response_event === "object" && event.agent_response_event !== null
        ? (event.agent_response_event as Record<string, unknown>)
        : {};
      const text = stringValue(responseEvent.agent_response);
      if (text) {
        this.context.onTranscript({ role: "agent", text, final: true });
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

      const result = await executeSagaTool(this.context, {
        name,
        arguments: parameters,
        callId: toolCallId,
      });

      this.ws?.send(JSON.stringify({
        type: "client_tool_result",
        tool_call_id: toolCallId,
        result: JSON.stringify(result),
        is_error: isActionResult(result) ? !result.ok : false,
      }));
      return;
    }

    if (event.type === "error") {
      const messageText = stringValue(event.message) ?? "ElevenLabs realtime session error.";
      this.context.onStatus("error", messageText);
      this.context.onTranscript({ role: "system", text: messageText, final: true });
    }
  }

  disconnect(): void {
    this.intentionallyClosed = true;
    this.capture?.stop();
    this.capture = null;
    this.player.close();

    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }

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
    this.disconnect();
    const adapter = createAdapter(options.provider, normalizeContext(options));
    this.adapter = adapter;

    try {
      await adapter.connect();
    } catch (error) {
      if (this.adapter === adapter) {
        this.adapter = null;
      }
      adapter.disconnect();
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
