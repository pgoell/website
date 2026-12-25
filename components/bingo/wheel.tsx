"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { CATEGORY, COLORS, type Color, type Spin } from "@/lib/bingo/types";
import s from "./bingo.module.css";

const STEP = 360 / COLORS.length;
const SPIN_MS = 3000;
const OUTER = 88;
const INNER = 30;

const point = (r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  return `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
};
// One fifth of the ring, centred on the top.
const WEDGE = `M${point(INNER, -STEP / 2)} L${point(OUTER, -STEP / 2)} A${OUTER} ${OUTER} 0 0 1 ${point(OUTER, STEP / 2)} L${point(INNER, STEP / 2)} A${INNER} ${INNER} 0 0 0 ${point(INNER, -STEP / 2)}Z`;

const angleOf = (color: Color) => -COLORS.indexOf(color) * STEP;

/**
 * The dial that picks the colour. It turns on every new spin and tells the
 * room when it has come to rest, so nobody reads the result early.
 */
export function Wheel({
  spin,
  onRest,
}: {
  spin: Spin | null;
  onRest: (n: number | null) => void;
}) {
  const t = useTranslations("games.bingo");
  const [turn, setTurn] = useState(() => (spin ? angleOf(spin.color) : 0));
  const seen = useRef<number | null | undefined>(undefined);
  const n = spin?.n ?? null;
  const color = spin?.color;

  useEffect(() => {
    const first = seen.current === undefined;
    if (seen.current === n) return;
    seen.current = n;
    if (first || !color) {
      onRest(n);
      return;
    }
    // Five full turns on, then forward to the colour.
    setTurn((was) => {
      const on = (((angleOf(color) - was) % 360) + 360) % 360;
      return was + 5 * 360 + on;
    });
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => onRest(n), still ? 0 : SPIN_MS);
    return () => clearTimeout(timer);
  }, [n, color, onRest]);

  return (
    <div className={s.dialBox}>
      <span className={s.pointer} aria-hidden="true" />
      <svg viewBox="-100 -100 200 200" className={s.dial} aria-hidden="true">
        <circle
          r="96"
          fill="none"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="5"
          strokeDasharray="1.5 3"
        />
        <g className={s.turn} style={{ transform: `rotate(${turn}deg)` }}>
          {COLORS.map((c, i) => (
            <g key={c} data-color={c} transform={`rotate(${i * STEP})`}>
              <path
                d={WEDGE}
                fill="var(--c)"
                stroke="#050606"
                strokeWidth="2.5"
              />
              <text y="-64" textAnchor="middle">
                {t(`short.${CATEGORY[c]}`)}
              </text>
            </g>
          ))}
        </g>
        <circle r="26" fill="#050606" stroke="rgba(255,255,255,0.22)" />
        <text className={s.hubText} y="7" textAnchor="middle">
          {String(n ?? 0).padStart(2, "0")}
        </text>
      </svg>
    </div>
  );
}
