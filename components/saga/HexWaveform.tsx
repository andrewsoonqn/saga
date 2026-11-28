"use client";

import { useEffect, useRef } from "react";

type HexMode = "offline" | "muted" | "listening" | "speaking" | "acting" | "waiting";

type HexWaveformProps = {
  mode: HexMode;
  level?: number;
  className?: string;
};

const ROWS = 7;

export function HexWaveform({ mode, level = 0, className }: HexWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef(mode);
  const levelRef = useRef(level);

  modeRef.current = mode;
  levelRef.current = level;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const MAX_HALF = 40;
    const history = new Float32Array(MAX_HALF + 1);
    const afterglow = new Float32Array((MAX_HALF * 2 + 1) * ROWS);
    let smoothed = 0;
    let peak = 0.22;
    let phase = 0;
    let lastShift = 0;
    let raf = 0;

    const draw = (now: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(120, Math.round(rect.width));
      const height = Math.max(56, Math.round(rect.height));

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const padY = 9;
      const pitch = (height - padY * 2) / (ROWS - 1);
      const padX = 12;
      let cols = Math.floor((width - padX * 2) / pitch) + 1;
      if (cols % 2 === 0) cols -= 1;
      cols = Math.max(15, Math.min(MAX_HALF * 2 + 1, cols));
      const center = Math.floor(cols / 2);
      const gridW = (cols - 1) * pitch;
      const startX = (width - gridW) / 2;
      const dotR = Math.max(1.6, pitch * 0.31);
      const midRow = (ROWS - 1) / 2;

      const currentMode = modeRef.current;
      const rawLevel = Math.max(0, Math.min(1, levelRef.current));

      let target = 0;
      if (currentMode === "speaking") {
        const synthetic = 0.34 + 0.26 * Math.sin(phase * 3.1) * Math.cos(phase * 1.3) + 0.16 * Math.sin(phase * 5.7);
        const input = rawLevel > 0.02 ? rawLevel : Math.abs(synthetic);
        peak = Math.max(input, peak * 0.992, 0.18);
        target = Math.min(1, input / peak);
      } else if (currentMode === "listening") {
        const input = rawLevel > 0.015 ? rawLevel * 1.4 : 0.08 + 0.04 * Math.sin(phase * 1.4);
        peak = Math.max(input, peak * 0.995, 0.22);
        target = Math.min(0.85, input / peak);
      } else if (currentMode === "acting" || currentMode === "waiting") {
        target = 0.22 + 0.14 * (0.5 + 0.5 * Math.sin(phase * 2.2));
      } else {
        target = 0.03;
      }

      const attack = 0.45;
      const release = 0.86;
      smoothed = target > smoothed ? smoothed + (target - smoothed) * attack : smoothed * release + target * (1 - release);

      if (!reducedMotion && now - lastShift > 38) {
        lastShift = now;
        for (let i = center; i > 0; i--) {
          history[i] = history[i - 1] * 0.94;
        }
        history[0] = smoothed;
      } else if (reducedMotion) {
        for (let i = 0; i <= center; i++) {
          const taper = 1 - i / (center + 1);
          history[i] = smoothed * taper;
        }
      }

      phase += 0.045;

      const muted = currentMode === "offline" || currentMode === "muted";
      const waiting = currentMode === "waiting";

      for (let c = 0; c < cols; c++) {
        const distFromCenter = Math.abs(c - center);
        const amp = history[distFromCenter] ?? 0;
        const edgeFade = 1 - Math.pow(distFromCenter / (center + 1.2), 1.6);
        const waveHalfHeight = Math.max(0.25, amp * midRow * (0.45 + 0.65 * edgeFade));
        const ripple = Math.sin(phase * 2.4 - distFromCenter * 0.42) * 0.28 * amp;

        for (let r = 0; r < ROWS; r++) {
          const idx = r * (MAX_HALF * 2 + 1) + c;
          const dy = Math.abs(r - midRow - ripple);
          const inside = dy <= waveHalfHeight;
          const crest = Math.abs(dy - waveHalfHeight) < 0.72;
          let energy = 0;

          if (inside) {
            energy = crest ? 1 : 0.42 + 0.35 * (1 - dy / Math.max(0.5, waveHalfHeight));
          }
          energy *= 0.35 + 0.65 * edgeFade;

          const prev = afterglow[idx];
          const next = energy > prev ? energy : prev * 0.89;
          afterglow[idx] = next;

          const x = startX + c * pitch;
          const y = padY + r * pitch;

          if (next < 0.06 || muted) {
            ctx.fillStyle = muted ? "rgba(120, 128, 138, 0.14)" : "rgba(116, 128, 170, 0.14)";
            ctx.beginPath();
            ctx.arc(x, y, dotR * 0.85, 0, Math.PI * 2);
            ctx.fill();
            continue;
          }

          if (waiting) {
            const alpha = Math.min(0.95, 0.25 + next * 0.75);
            ctx.fillStyle = next > 0.75 ? `rgba(251, 224, 148, ${alpha})` : `rgba(218, 174, 78, ${alpha * 0.85})`;
          } else {
            const alpha = Math.min(0.98, 0.22 + next * 0.78);
            ctx.fillStyle =
              next > 0.78
                ? `rgba(222, 232, 255, ${alpha})`
                : next > 0.42
                  ? `rgba(139, 149, 252, ${alpha})`
                  : `rgba(92, 98, 214, ${alpha * 0.85})`;
          }

          ctx.beginPath();
          ctx.arc(x, y, dotR * (0.9 + next * 0.22), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!reducedMotion) {
        raf = requestAnimationFrame(draw);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div
      className={`relative overflow-hidden rounded-[12px] border border-white/[0.06] bg-[#14161A] ${className ?? ""}`}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
