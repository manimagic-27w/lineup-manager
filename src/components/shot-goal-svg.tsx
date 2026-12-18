"use client";

import { useRef } from "react";
import { GOALIE_BOX, SHOT_VIEW } from "@/lib/shot-chart";
import { cn } from "@/lib/utils";

/** One dot on the picture. A goal is filled in; any other shot is an open circle. */
export type ShotDot = { id: string; x: number; y: number; filled: boolean; color: string; label?: string };

const S = 100; // goal-frame units are scaled by 100 inside the SVG
const VB = `${SHOT_VIEW.x * S} ${SHOT_VIEW.y * S} ${SHOT_VIEW.w * S} ${SHOT_VIEW.h * S}`;

/**
 * The goal picture used to place a shot and to show them all: the goal frame with a net, plenty of
 * space around it for shots that missed, and a stick-figure goalie in the middle. Tap it (when
 * `onPick` is given) to choose a spot; the position comes back in goal-frame units.
 */
export function ShotGoalSvg({
  dots = [],
  pending,
  pendingColor = "#1d4ed8",
  pendingFilled = false,
  onPick,
  className,
  ariaLabel = "Goal",
}: {
  dots?: ShotDot[];
  pending?: { x: number; y: number } | null;
  pendingColor?: string;
  pendingFilled?: boolean;
  onPick?: (pos: { x: number; y: number }) => void;
  className?: string;
  ariaLabel?: string;
}) {
  const ref = useRef<SVGSVGElement>(null);

  function pick(e: React.PointerEvent<SVGSVGElement>) {
    if (!onPick || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const x = SHOT_VIEW.x + ((e.clientX - r.left) / r.width) * SHOT_VIEW.w;
    const y = SHOT_VIEW.y + ((e.clientY - r.top) / r.height) * SHOT_VIEW.h;
    onPick({ x, y });
  }

  const netLines: React.ReactNode[] = [];
  for (let i = 1; i < 10; i++) {
    netLines.push(<line key={`v${i}`} x1={i * 10} y1={0} x2={i * 10} y2={100} stroke="#cbd5e1" strokeWidth={0.6} />);
    netLines.push(<line key={`h${i}`} x1={0} y1={i * 10} x2={100} y2={i * 10} stroke="#cbd5e1" strokeWidth={0.6} />);
  }

  return (
    <svg
      ref={ref}
      viewBox={VB}
      role="img"
      aria-label={ariaLabel}
      onPointerDown={onPick ? pick : undefined}
      className={cn("block w-full touch-manipulation select-none rounded-lg border border-slate-300 bg-emerald-50", onPick && "cursor-crosshair", className)}
      style={{ aspectRatio: `${SHOT_VIEW.w} / ${SHOT_VIEW.h}` }}
    >
      {/* ground */}
      <rect x={SHOT_VIEW.x * S} y={100} width={SHOT_VIEW.w * S} height={(SHOT_VIEW.y + SHOT_VIEW.h) * S - 100} fill="#bbf7d0" />
      {/* net */}
      <rect x={0} y={0} width={100} height={100} fill="#f8fafc" />
      {netLines}
      {/* posts and crossbar */}
      <path d="M0 100 V0 H100 V100" fill="none" stroke="#dc2626" strokeWidth={4} strokeLinejoin="round" />
      <line x1={SHOT_VIEW.x * S} y1={100} x2={(SHOT_VIEW.x + SHOT_VIEW.w) * S} y2={100} stroke="#16a34a" strokeWidth={1.5} />
      {/* stick-figure goalie */}
      <g stroke="#334155" strokeWidth={3} strokeLinecap="round" fill="none">
        <circle cx={50} cy={24} r={7} fill="#e2e8f0" />
        <line x1={50} y1={31} x2={50} y2={64} />
        <line x1={50} y1={40} x2={33} y2={30} />
        <line x1={50} y1={40} x2={68} y2={30} />
        <line x1={68} y1={30} x2={76} y2={10} />
        <line x1={50} y1={64} x2={40} y2={94} />
        <line x1={50} y1={64} x2={60} y2={94} />
      </g>
      <rect
        x={GOALIE_BOX.x0 * S}
        y={GOALIE_BOX.y0 * S}
        width={(GOALIE_BOX.x1 - GOALIE_BOX.x0) * S}
        height={(GOALIE_BOX.y1 - GOALIE_BOX.y0) * S}
        fill="none"
        stroke="#94a3b8"
        strokeWidth={0.8}
        strokeDasharray="3 3"
      />
      {/* shots already recorded */}
      {dots.map((d) => (
        <circle
          key={d.id}
          cx={d.x * S}
          cy={d.y * S}
          r={4.2}
          fill={d.filled ? d.color : "rgba(255,255,255,0.35)"}
          fillOpacity={d.filled ? 0.85 : 1}
          stroke={d.color}
          strokeWidth={1.8}
        >
          {d.label && <title>{d.label}</title>}
        </circle>
      ))}
      {/* the spot being chosen */}
      {pending && (
        <circle cx={pending.x * S} cy={pending.y * S} r={5.5} fill={pendingFilled ? pendingColor : "rgba(255,255,255,0.5)"} stroke={pendingColor} strokeWidth={2.4} />
      )}
    </svg>
  );
}
