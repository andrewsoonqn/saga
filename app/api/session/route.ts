import { NextResponse } from "next/server";

import { SAGA_TOOL_DEFINITIONS } from "@/lib/saga/actions";
import { sagaVoiceProviders, type SagaVoiceProvider } from "@/lib/saga/realtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OPENAI_REALTIME_SESSIONS_URL = "https://api.openai.com/v1/realtime/client_secrets";
const ELEVENLABS_SIGNED_URL = "https://api.elevenlabs.io/v1/convai/conversation/get-signed-url";
const INWORLD_SESSION_TOKEN_URL = "https://api.inworld.ai/v1/sessionTokens/token:generate";
const INWORLD_REALTIME_CALLS_URL = "https://api.inworld.ai/v1/realtime/calls";
const INWORLD_ICE_SERVERS_URL = "https://api.inworld.ai/v1/realtime/ice-servers";

const DEFAULT_OPENAI_MODEL = "gpt-realtime";
const RATE_WINDOW_MS = 60_000;
const MAX_MINTS_PER_IP_PER_MINUTE = 12;
const MAX_GLOBAL_MINTS_PER_MINUTE = 60;
const ipMintLog = new Map<string, number[]>();
const globalMintLog: number[] = [];

function checkMintRateLimit(request: Request): boolean {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  while (globalMintLog.length > 0 && globalMintLog[0] < cutoff) globalMintLog.shift();
  if (globalMintLog.length >= MAX_GLOBAL_MINTS_PER_MINUTE) return false;

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const entries = (ipMintLog.get(ip) ?? []).filter((ts) => ts >= cutoff);
  if (entries.length >= MAX_MINTS_PER_IP_PER_MINUTE) {
    ipMintLog.set(ip, entries);
    return false;
  }
  entries.push(now);
  ipMintLog.set(ip, entries);
  globalMintLog.push(now);
  return true;
}

function isSagaVoiceProvider(value: unknown): value is SagaVoiceProvider {
  return typeof value === "string" && sagaVoiceProviders.includes(value as SagaVoiceProvider);
}

function jsonSuccess(payload: Record<string, unknown>) {
  return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
}

function jsonError(
  provider: SagaVoiceProvider | null,
  status: number,
  code: string,
  message: string
) {
  return NextResponse.json(
    {
      ok: false,
      ...(provider ? { provider } : {}),
      error: { code, message },
    },
    { status }
  );
}

function missingEnv(provider: SagaVoiceProvider, code: string, variable: string) {
  return jsonError(provider, 503, code, `${variable} is not configured on the server.`);
}

function sagaInstructions(demoSlug: string | undefined): string {
  return [
    "You are Saga, a live voice product demo guide embedded beside a real product UI.",
    demoSlug ? `The current demo is: ${demoSlug}.` : "The current demo is a controlled product feature preview.",
    "Your job is to guide the visitor through the live interface and show answers on screen, not merely describe where to click.",
    "Rules:",
    "1. Always use the UI tools before claiming an action happened. Call get_screen_state when you need current screen or target ids.",
    "2. Wait for every tool result. Only confirm an action when the returned observed result has ok=true. If ok=false, report the exact failure plainly.",
    "3. Never fabricate a click, navigation, highlight, publish, or approval.",
    "4. Before irreversible, external-facing, publishing, or human-approved actions, ask the visitor for explicit approval. If they refuse or do not approve in the UI, do not retry or claim success.",
    "5. If the visitor interrupts the guided walkthrough with a question, call start_detour, answer by using the real UI where useful, then offer to continue and call resume_tour only when they accept.",
    "6. Keep spoken responses concise and natural. Prefer showing the answer in the interface over long explanation.",
    "Available UI tools: get_screen_state, navigate, highlight, click, start_detour, resume_tour.",
  ].join("\n");
}

function stringField(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

async function parseJsonObject(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await response.json();
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function sanitizeUpstreamMessage(value: unknown, secrets: Array<string | undefined>): string {
  let message = typeof value === "string" && value.trim() ? value.trim() : "Upstream voice provider request failed.";
  for (const secret of secrets) {
    if (secret) {
      message = message.split(secret).join("[redacted]");
    }
  }
  return message.slice(0, 300);
}

async function createOpenAISession(instructions: string) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return missingEnv("openai", "missing_api_key", "OPENAI_API_KEY");
  }

  try {
    const response = await fetch(OPENAI_REALTIME_SESSIONS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        expires_after: { anchor: "created_at", seconds: 600 },
        session: {
          type: "realtime",
          model: DEFAULT_OPENAI_MODEL,
          instructions,
          tools: SAGA_TOOL_DEFINITIONS,
          tool_choice: "auto",
          audio: {
            input: {
              transcription: { model: "whisper-1" },
              turn_detection: {
                type: "server_vad",
                threshold: 0.82,
                prefix_padding_ms: 350,
                silence_duration_ms: 750,
              },
            },
            output: {
              voice: "alloy",
            },
          },
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });

    const data = await parseJsonObject(response);
    if (!response.ok) {
      const upstreamError = data && typeof data.error === "object" && data.error !== null
        ? (data.error as Record<string, unknown>).message
        : undefined;
      return jsonError(
        "openai",
        502,
        "upstream_error",
        sanitizeUpstreamMessage(upstreamError, [apiKey])
      );
    }

    const clientSecretValue =
      typeof data?.value === "string"
        ? data.value
        : data &&
            typeof data.client_secret === "object" &&
            data.client_secret !== null &&
            typeof (data.client_secret as Record<string, unknown>).value === "string"
          ? ((data.client_secret as Record<string, unknown>).value as string)
          : undefined;

    if (!clientSecretValue) {
      return jsonError("openai", 502, "invalid_upstream_response", "OpenAI did not return a realtime client secret.");
    }

    const expiresAtRaw =
      data?.expires_at ??
      (data && typeof data.client_secret === "object" && data.client_secret !== null
        ? (data.client_secret as Record<string, unknown>).expires_at
        : undefined);
    const expiresAt = typeof expiresAtRaw === "number"
      ? new Date(expiresAtRaw * 1000).toISOString()
      : typeof expiresAtRaw === "string"
        ? expiresAtRaw
        : undefined;

    if (!expiresAt) {
      return jsonError("openai", 502, "invalid_upstream_response", "OpenAI did not return a realtime client secret expiry.");
    }

    return jsonSuccess({
      ok: true,
      provider: "openai",
      clientSecret: clientSecretValue,
      model: typeof data?.model === "string" ? data.model : DEFAULT_OPENAI_MODEL,
      expiresAt,
    });
  } catch (error) {
    return jsonError(
      "openai",
      502,
      "upstream_error",
      sanitizeUpstreamMessage(error instanceof Error ? error.message : undefined, [apiKey])
    );
  }
}

async function createElevenLabsSession() {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  const agentId = process.env.ELEVENLABS_AGENT_ID?.trim();

  if (!apiKey) {
    return missingEnv("elevenlabs", "missing_api_key", "ELEVENLABS_API_KEY");
  }
  if (!agentId) {
    return missingEnv("elevenlabs", "missing_agent_id", "ELEVENLABS_AGENT_ID");
  }

  try {
    const url = `${ELEVENLABS_SIGNED_URL}?agent_id=${encodeURIComponent(agentId)}`;
    const response = await fetch(url, {
      method: "GET",
      headers: { "xi-api-key": apiKey },
      signal: AbortSignal.timeout(10_000),
    });

    const data = await parseJsonObject(response);
    if (!response.ok) {
      const upstreamError = data?.message ?? data?.detail ?? data?.error;
      return jsonError(
        "elevenlabs",
        502,
        "upstream_error",
        sanitizeUpstreamMessage(upstreamError, [apiKey])
      );
    }

    const signedUrl = typeof data?.signed_url === "string" ? data.signed_url : undefined;
    if (!signedUrl) {
      return jsonError("elevenlabs", 502, "invalid_upstream_response", "ElevenLabs did not return a signed websocket URL.");
    }

    return jsonSuccess({
      ok: true,
      provider: "elevenlabs",
      signedUrl,
    });
  } catch (error) {
    return jsonError(
      "elevenlabs",
      502,
      "upstream_error",
      sanitizeUpstreamMessage(error instanceof Error ? error.message : undefined, [apiKey])
    );
  }
}

function inworldWorkspaceResource(workspace: string): string {
  return workspace.startsWith("workspaces/") ? workspace : `workspaces/${workspace}`;
}

async function createInworldSession() {
  const apiKey = process.env.INWORLD_API_KEY?.trim();
  const workspace = process.env.INWORLD_WORKSPACE?.trim();

  if (!apiKey) {
    return missingEnv("inworld", "missing_api_key", "INWORLD_API_KEY");
  }
  if (!workspace) {
    return missingEnv("inworld", "missing_workspace", "INWORLD_WORKSPACE");
  }

  try {
    const response = await fetch(INWORLD_SESSION_TOKEN_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ resources: [inworldWorkspaceResource(workspace)] }),
      signal: AbortSignal.timeout(10_000),
    });

    const data = await parseJsonObject(response);
    if (!response.ok) {
      const upstreamError = data?.message ?? data?.error ?? data?.details;
      return jsonError(
        "inworld",
        502,
        "upstream_error",
        sanitizeUpstreamMessage(upstreamError, [apiKey])
      );
    }

    const token = typeof data?.token === "string" ? data.token : undefined;
    if (!token) {
      return jsonError("inworld", 502, "invalid_upstream_response", "Inworld did not return a realtime session token.");
    }

    let iceServers: unknown[] = [];
    try {
      const iceResponse = await fetch(INWORLD_ICE_SERVERS_URL, {
        headers: { Authorization: `Basic ${apiKey}` },
        signal: AbortSignal.timeout(5_000),
      });
      const iceData = await parseJsonObject(iceResponse);
      if (iceResponse.ok && Array.isArray(iceData?.ice_servers)) {
        iceServers = iceData.ice_servers;
      }
    } catch {
      iceServers = [];
    }

    return jsonSuccess({
      ok: true,
      provider: "inworld",
      sessionToken: token,
      workspace,
      endpoint: INWORLD_REALTIME_CALLS_URL,
      expiresAt: typeof data?.expirationTime === "string" ? data.expirationTime : undefined,
      sessionId: typeof data?.sessionId === "string" ? data.sessionId : undefined,
      iceServers,
    });
  } catch (error) {
    return jsonError(
      "inworld",
      502,
      "upstream_error",
      sanitizeUpstreamMessage(error instanceof Error ? error.message : undefined, [apiKey])
    );
  }
}

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return jsonError(null, 400, "invalid_json", "Request body must be valid JSON.");
  }

  const record = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const provider = record.provider;

  if (!isSagaVoiceProvider(provider)) {
    return jsonError(null, 400, "invalid_provider", "Provider must be one of: openai, elevenlabs, inworld.");
  }

  if (!checkMintRateLimit(request)) {
    return jsonError(provider, 429, "rate_limited", "Too many voice session requests. Wait a moment and retry.");
  }

  const demoSlug = stringField(record.demoSlug);

  if (provider === "openai") {
    return createOpenAISession(sagaInstructions(demoSlug));
  }

  if (provider === "elevenlabs") {
    return createElevenLabsSession();
  }

  return createInworldSession();
}
