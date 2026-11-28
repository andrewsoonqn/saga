import { NextResponse } from "next/server";

import { sagaVoiceProviders, type SagaVoiceProvider } from "@/lib/saga/realtime";

function isSagaVoiceProvider(value: unknown): value is SagaVoiceProvider {
  return typeof value === "string" && sagaVoiceProviders.includes(value as SagaVoiceProvider);
}

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "invalid_json",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 }
    );
  }

  const provider =
    typeof body === "object" && body !== null && "provider" in body
      ? body.provider
      : undefined;

  if (!isSagaVoiceProvider(provider)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "invalid_provider",
          message: "Provider must be one of: openai, elevenlabs, inworld.",
        },
      },
      { status: 400 }
    );
  }

  return NextResponse.json(
    {
      ok: false,
      provider,
      error: {
        code: "not_implemented",
        message: "Realtime session minting is not implemented yet.",
      },
    },
    { status: 501 }
  );
}
