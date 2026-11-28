"use client";

import { Mic, MicOff } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

type SagaStageProps = {
  demoSlug: string;
};

export function SagaStage({ demoSlug }: SagaStageProps) {
  const [muted, setMuted] = useState(false);

  return (
    <main className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="flex items-center justify-between border-b border-border px-6 py-4">
        <div>
          <p className="text-sm text-muted-foreground">Saga demo shell</p>
          <h1 className="text-xl font-semibold">{demoSlug}</h1>
        </div>
        <Button
          type="button"
          variant="outline"
          aria-pressed={muted}
          onClick={() => setMuted((current) => !current)}
        >
          {muted ? <MicOff data-icon="inline-start" /> : <Mic data-icon="inline-start" />}
          {muted ? "Unmute" : "Mute"}
        </Button>
      </header>

      <section className="grid flex-1 gap-4 p-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-h-[32rem] items-center justify-center rounded-xl border border-border bg-card text-card-foreground">
          <div className="flex max-w-md flex-col gap-2 text-center">
            <h2 className="text-2xl font-semibold">Product demo target</h2>
            <p className="text-sm text-muted-foreground">
              The controlled demo product mounts here after the feature path is locked.
            </p>
          </div>
        </div>

        <aside className="flex min-h-40 flex-col justify-between rounded-xl border border-border bg-card p-4 text-card-foreground">
          <div className="flex flex-col gap-2">
            <h2 className="font-medium">Saga</h2>
            <p className="text-sm text-muted-foreground">
              Voice session controls and status appear here.
            </p>
          </div>
          <p className="text-sm text-muted-foreground">
            {muted ? "Microphone muted" : "Microphone ready"}
          </p>
        </aside>
      </section>
    </main>
  );
}
