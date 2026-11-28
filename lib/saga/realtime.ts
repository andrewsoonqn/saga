import type { ActionResult, ScreenState } from "@/lib/saga/actions";

export const sagaVoiceProviders = ["openai", "elevenlabs", "inworld"] as const;

export type SagaVoiceProvider = (typeof sagaVoiceProviders)[number];

export type SagaToolName = "get_screen_state" | "navigate" | "highlight" | "click";

export type SagaToolCall = {
  name: SagaToolName;
  arguments: Record<string, unknown>;
};

export type SagaToolResult = ScreenState | ActionResult;

export type RealtimeSessionRequest = {
  provider: SagaVoiceProvider;
  demoSlug: string;
};

export type RealtimeSession = {
  provider: SagaVoiceProvider;
  clientSecret: string;
  expiresAt: string;
};

export interface RealtimeProviderAdapter {
  provider: SagaVoiceProvider;
  createSession(request: RealtimeSessionRequest): Promise<RealtimeSession>;
  dispatchTool(call: SagaToolCall): Promise<SagaToolResult>;
}
