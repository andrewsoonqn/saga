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
  radius: number;
  containerWidth: number;
  containerHeight: number;
};

const OFFSET = 3; // gap between target and ring
const STROKE = 2;
const LABEL_HEIGHT = 22;
const LABEL_GAP = 6;
const LABEL_MAX = 280;

function sameRect(a: Rect | null, b: Rect | null) {
  return Boolean(
    a &&
      b &&
      Math.abs(a.x - b.x) < 0.5 &&
      Math.abs(a.y - b.y) < 0.5 &&
      Math.abs(a.width - b.width) < 0.5 &&
      Math.abs(a.height - b.height) < 0.5 &&
      a.radius === b.radius &&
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
      const escaped = typeof CSS === "undefined" ? target.targetId : CSS.escape(target.targetId);
      const element = container?.querySelector<HTMLElement>(`[data-saga-target="${escaped}"]`);
      if (!container || !element || !element.getClientRects().length) {
        setRect(null);
      } else {
        const containerBox = container.getBoundingClientRect();
        const targetBox = element.getBoundingClientRect();
        const radius = Number.parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
        const next = {
          x: targetBox.left - containerBox.left,
          y: targetBox.top - containerBox.top,
          width: targetBox.width,
          height: targetBox.height,
          radius,
          containerWidth: containerBox.width,
          containerHeight: containerBox.height,
        };
        setRect((current) => (sameRect(current, next) ? current : next));
      }
      frame = requestAnimationFrame(measure);
    };

    frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [containerRef, target]);

  if (!target || !rect) return null;

  const inset = OFFSET + STROKE;
  const ring = {
    left: Math.max(2, rect.x - inset),
    top: Math.max(2, rect.y - inset),
    width: Math.min(rect.width + inset * 2, rect.containerWidth - 4),
    height: rect.height + inset * 2,
    borderRadius: Math.min(rect.radius + inset, (rect.height + inset * 2) / 2),
  };

  const flipBelow = ring.top < LABEL_HEIGHT + LABEL_GAP + 4;
  const labelTop = flipBelow ? ring.top + ring.height + LABEL_GAP : ring.top - LABEL_GAP - LABEL_HEIGHT;
  const anchorRight = ring.left + LABEL_MAX > rect.containerWidth - 8;
  const labelPosition = anchorRight
    ? { right: Math.max(8, rect.containerWidth - (ring.left + ring.width)), top: labelTop }
    : { left: ring.left, top: labelTop };

  return (
    <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
      <div key={`${target.targetId}:${target.label ?? ""}`} className="saga-spotlight-in absolute inset-0" aria-hidden="true">
        <div
          className="saga-spotlight-move absolute border-2 border-[#426FC7]"
          style={ring}
        />
        <div
          className="saga-spotlight-move absolute flex h-[22px] max-w-[280px] items-center truncate rounded-[5px] bg-[#294D92] px-2 text-[12px] font-medium leading-none text-white"
          style={labelPosition}
        >
          {target.label ?? target.targetId}
        </div>
      </div>
      <span className="sr-only" role="status">
        {target.label ?? target.targetId}
      </span>
    </div>
  );
}
