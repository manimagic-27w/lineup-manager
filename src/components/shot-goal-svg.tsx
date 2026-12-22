"use client";

import { useRef } from "react";
import { SHOT_VIEW } from "@/lib/shot-chart";
import { cn } from "@/lib/utils";

/** One dot on the picture. A goal is filled in; any other shot is an open circle. */
export type ShotDot = { id: string; x: number; y: number; filled: boolean; color: string; label?: string };

const S = 100; // goal-frame units are scaled by 100 inside the SVG
const VB = `${SHOT_VIEW.x * S} ${SHOT_VIEW.y * S} ${SHOT_VIEW.w * S} ${SHOT_VIEW.h * S}`;

const ROUND = { strokeLinecap: "round", strokeLinejoin: "round" } as const;

/**
 * A goalie in a ready stance (goal-frame units x 100): wide, knees bent, helmet with cage, shoulder
 * pads, gloves, shin guards and cleats, holding a goalie stick across the body. Drawn facing the
 * viewer and mirrored, so the stick head is up on the left of the picture: the top hand (at the
 * chest) is the goalie's own right hand and the bottom hand (at the waist) is the left.
 */
function GoalieFigure() {
  return (
      <g transform="translate(100 0) scale(-1 1)" {...ROUND}>
        {/* legs */}
        <path d="M43 61 L33 77" stroke="#0f172a" strokeWidth={11.6} />
        <path d="M57 61 L67 77" stroke="#0f172a" strokeWidth={11.6} />
        <path d="M43 61 L33 77" stroke="#1e3a8a" strokeWidth={9.6} />
        <path d="M57 61 L67 77" stroke="#1e3a8a" strokeWidth={9.6} />
        <path d="M33 77 L28.5 92" stroke="#0f172a" strokeWidth={9} />
        <path d="M67 77 L71.5 92" stroke="#0f172a" strokeWidth={9} />
        <path d="M33 77 L28.5 92" stroke="#e2e8f0" strokeWidth={7} />
        <path d="M67 77 L71.5 92" stroke="#e2e8f0" strokeWidth={7} />
        <path d="M33 79 L30 90 M67 79 L70 90" stroke="#94a3b8" strokeWidth={0.9} fill="none" />
        <circle cx={33} cy={77} r={5.2} fill="#cbd5e1" stroke="#0f172a" strokeWidth={1.1} />
        <circle cx={67} cy={77} r={5.2} fill="#cbd5e1" stroke="#0f172a" strokeWidth={1.1} />
        <path d="M18 95.5 Q18 91.3 26 91.3 H31 Q34 93.5 33 96.3 H19 Z" fill="#0f172a" />
        <path d="M82 95.5 Q82 91.3 74 91.3 H69 Q66 93.5 67 96.3 H81 Z" fill="#0f172a" />
        {/* shorts and belt */}
        <path d="M39.5 55 H60.5 L64.5 68 H35.5 Z" fill="#1e3a8a" stroke="#0f172a" strokeWidth={1} />
        <path d="M40 56 H60" stroke="#0f172a" strokeWidth={2} />
        {/* torso */}
        <path d="M36.5 41 Q36 33.5 44 33.5 H56 Q64 33.5 63.5 41 L60 60 H40 Z" fill="#2563eb" stroke="#0f172a" strokeWidth={1.4} />
        <path d="M42 40 Q50 45 58 40" fill="none" stroke="#1d4ed8" strokeWidth={1.3} />
        <path d="M41.5 50 Q50 54 58.5 50" fill="none" stroke="#1d4ed8" strokeWidth={1.2} />
        <path d="M43 56 H57" stroke="#1d4ed8" strokeWidth={1.2} />
        {/* shoulder pads */}
        <ellipse cx={38} cy={37.5} rx={5.6} ry={4.6} fill="#3b82f6" stroke="#0f172a" strokeWidth={1.1} />
        <ellipse cx={62} cy={37.5} rx={5.6} ry={4.6} fill="#3b82f6" stroke="#0f172a" strokeWidth={1.1} />
        {/* arms: upper arm and forearm, with elbow pads */}
        <path d="M61.5 40 L69 51 L58.5 42.5" fill="none" stroke="#0f172a" strokeWidth={8.8} />
        <path d="M61.5 40 L69 51 L58.5 42.5" fill="none" stroke="#1d4ed8" strokeWidth={6.6} />
        <path d="M38.5 40 L31 52 L44 60" fill="none" stroke="#0f172a" strokeWidth={8.8} />
        <path d="M38.5 40 L31 52 L44 60" fill="none" stroke="#1d4ed8" strokeWidth={6.6} />
        <circle cx={69} cy={51} r={3.4} fill="#3b82f6" stroke="#0f172a" strokeWidth={1} />
        <circle cx={31} cy={52} r={3.4} fill="#3b82f6" stroke="#0f172a" strokeWidth={1} />
        {/* stick: shaft across the body, butt end, big goalie head with mesh */}
        <line x1={65.1} y1={31.3} x2={32.5} y2={75.5} stroke="#0f172a" strokeWidth={3.8} />
        <line x1={65.1} y1={31.3} x2={32.5} y2={75.5} stroke="#92400e" strokeWidth={2.4} />
        <circle cx={32.5} cy={75.5} r={2} fill="#0f172a" />
        <g transform="translate(65.1 31.3) rotate(36.4) scale(1.18)">
          <path d="M0 0 C-9 -6 -11 -19 -5 -23.5 C-1.2 -26.5 4.5 -26 7.5 -21.5 C10.8 -15.5 8.5 -6 0 0 Z" fill="#e2e8f0" stroke="#1e293b" strokeWidth={2.1} />
          <path d="M-4.6 -21.5 C-8 -17 -6 -7.5 0 -2.5" fill="none" stroke="#475569" strokeWidth={0.8} />
          <g stroke="#94a3b8" strokeWidth={0.7} fill="none">
            <path d="M-6.5 -19 L6 -9" />
            <path d="M-3.5 -23.5 L8 -13.5" />
            <path d="M-8.5 -13 L2.5 -4" />
            <path d="M5 -23 L-8 -11" />
            <path d="M1 -25 L-9 -15.5" />
            <path d="M8 -16.5 L-2.5 -4" />
          </g>
        </g>
        {/* gloves */}
        <circle cx={58} cy={41.5} r={4.9} fill="#f59e0b" stroke="#0f172a" strokeWidth={1.3} />
        <circle cx={44} cy={60} r={4.9} fill="#f59e0b" stroke="#0f172a" strokeWidth={1.3} />
        <path d="M55.6 39.6 L60.4 43.4 M56.3 38.4 L61.3 42" stroke="#b45309" strokeWidth={0.8} fill="none" />
        <path d="M41.8 58 L46.4 61.9 M42.6 56.9 L47.4 60.6" stroke="#b45309" strokeWidth={0.8} fill="none" />
        {/* neck, helmet and cage */}
        <rect x={46.3} y={31} width={7.4} height={4.3} rx={1.6} fill="#fcd9b6" stroke="#0f172a" strokeWidth={0.8} />
        <path d="M40.5 25 C40.5 14 59.5 14 59.5 25 V27.8 C59.5 33.4 55.4 35.4 50 35.4 C44.6 35.4 40.5 33.4 40.5 27.8 Z" fill="#1e293b" stroke="#0f172a" strokeWidth={1.2} />
        <path d="M50 15.2 V21.5" stroke="#64748b" strokeWidth={1.2} />
        <path d="M43.2 23.6 H56.8 V28.6 C56.8 31.8 53.6 33.4 50 33.4 C46.4 33.4 43.2 31.8 43.2 28.6 Z" fill="#cbd5e1" fillOpacity={0.5} stroke="#e2e8f0" strokeWidth={0.9} />
        <path d="M43.2 26 H56.8 M43.6 29 H56.4 M50 23.6 V33.4 M46.6 23.6 V32.8 M53.4 23.6 V32.8" stroke="#f8fafc" strokeWidth={0.7} fill="none" />
      </g>
  );
}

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
      {/* the goalie: helmet and cage, pads, gloves and a goalie stick held across the body */}
      <GoalieFigure />
      {/* shots already recorded */}
      {dots.map((d) => (
        <circle
          key={d.id}
          cx={d.x * S}
          cy={d.y * S}
          r={4.2}
          fill={d.filled ? d.color : "rgba(255,255,255,0.65)"}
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
