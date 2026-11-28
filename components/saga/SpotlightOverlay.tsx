"use client";

import { useEffect, useState, type RefObject } from "react";

type SpotlightOverlayProps = {
  containerRef: RefObject<HTMLElement | null>;
  target: { targetId: string; label?: string } | null;
};

type Rect = {
  x: number;
  y: number;
  width: number;
  height: number;
  containerWidth: number;
  containerHeight: number;
};

function sameRect(a: Rect | null, b: Rect | null) {
  return Boolean(
    a &&
      b &&
      Math.abs(a.x - b.x) < 0.5 &&
      Math.abs(a.y - b.y) < 0.5 &&
      Math.abs(a.width - b.width) < 0.5 &&
      Math.abs(a.height - b.height) < 0.5 &&
      a.containerWidth === b.containerWidth &&
      a.containerHeight === b.containerHeight
  );
}

export function SpotlightOverlay({ containerRef, target }: SpotlightOverlayProps) {
  const [rect, setRect] = useState<Rect | null>(null);

  useEffect(() => {
    if (!target) {
      setRect(null);
      return;
    }

    let frame = 0;
    const measure = () => {
      const container = containerRef.current;
      const element = container?.querySelector<HTMLElement>(`[data-saga-target="${target.targetId}"]`);
      if (!container || !element || !element.getClientRects().length) {
        setRect(null);
      } else {
        const containerBox = container.getBoundingClientRect();
        const targetBox = element.getBoundingClientRect();
        const next = {
          x: targetBox.left - containerBox.left,
          y: targetBox.top - containerBox.top,
          width: targetBox.width,
          height: targetBox.height,
          containerWidth: containerBox.width,
          containerHeight: containerBox.height,
        };
        setRect((current) => (sameRect(current, next) ? current : next));
      }
      frame = requestAnimationFrame(measure);
    };

    frame = requestAnimationFrame(measure);
    const refresh = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    window.addEventListener("resize", refresh);
    window.addEventListener("scroll", refresh, true);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", refresh);
      window.removeEventListener("scroll", refresh, true);
    };
  }, [containerRef, target]);

  if (!target || !rect) return null;

  const pad = 8;
  const ring = {
    left: Math.max(4, rect.x - pad),
    top: Math.max(4, rect.y - pad),
    width: rect.width + pad * 2,
    height: rect.height + pad * 2,
  };
  const pillWidth = 220;
  const above = rect.y > 96;
  const pillLeft = Math.min(
    Math.max(12, rect.x + rect.width / 2 - pillWidth / 2),
    Math.max(12, rect.containerWidth - pillWidth - 12)
  );
  const pillTop = above
    ? Math.max(10, ring.top - 62)
    : Math.min(rect.containerHeight - 54, ring.top + ring.height + 16);

  return (
    <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
      <div
        className="absolute rounded-xl border-2 border-cyan-300 shadow-[0_0_0_4px_rgba(34,211,238,0.2),0_0_28px_rgba(34,211,238,0.8)] transition-all duration-150"
        style={ring}
      />
      <div
        className="absolute h-3.5 w-3.5 rotate-45 bg-cyan-300 shadow-[0_0_14px_rgba(34,211,238,0.9)] transition-all duration-150"
        style={{
          left: Math.min(Math.max(14, rect.x + rect.width / 2 - 7), rect.containerWidth - 22),
          top: above ? ring.top - 11 : ring.top + ring.height + 4,
        }}
      />
      <div
        className="absolute w-[220px] rounded-full border border-cyan-200/70 bg-neutral-950/95 px-3.5 py-2 text-center text-xs font-semibold text-cyan-50 shadow-2xl transition-all duration-150"
        style={{ left: pillLeft, top: pillTop }}
      >
        {target.label ?? target.targetId}
      </div>
    </div>
  );
}
