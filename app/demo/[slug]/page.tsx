import { SagaStage } from "@/components/saga/SagaStage";
import type { SagaVoiceProvider } from "@/lib/saga/realtime";

type DemoPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function getInitialProvider(query: Awaited<DemoPageProps["searchParams"]>): SagaVoiceProvider {
  const entries = Object.entries(query);
  for (const key of ["provider", "track", ""]) {
    for (const [name, value] of entries) {
      if (name.toLowerCase() !== key || value === undefined) continue;
      for (const candidate of [value].flat()) {
        const provider = candidate.toLowerCase();
        if (provider === "chatgpt" || provider === "openai") return "openai";
        if (provider === "elevenlabs" || provider === "inworld") return provider;
      }
    }
  }
  return "openai";
}

export default async function DemoPage({ params, searchParams }: DemoPageProps) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  return <SagaStage slug={slug} initialProvider={getInitialProvider(query)} />;
}
