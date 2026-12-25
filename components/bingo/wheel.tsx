"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { CATEGORY, COLORS, type Color, type Spin } from "@/lib/bingo/types";
import { cn } from "@/lib/utils";
import { COLOR_CLASS } from "./colors";

const SEGMENT_DEG = 360 / COLORS.length;

function targetAngle(color: Color): number {
  const index = COLORS.indexOf(color);
  return (360 - index * SEGMENT_DEG) % 360;
}

function nextRotation(current: number, color: Color): number {
  const target = targetAngle(color);
  const currentMod = ((current % 360) + 360) % 360;
  const delta = (target - currentMod + 360) % 360;
  return current + 5 * 360 + delta;
}

interface WheelProps {
  spin: Spin | null;
  isHost?: boolean;
}

export function Wheel({ spin, isHost = false }: WheelProps) {
  const t = useTranslations("games.bingo");
  const [rotation, setRotation] = useState(() =>
    spin ? targetAngle(spin.color) : 0,
  );
  const [animate, setAnimate] = useState(false);
  const lastSpinNRef = useRef<number | null>(spin?.n ?? null);

  useEffect(() => {
    if (!spin) {
      lastSpinNRef.current = null;
      setAnimate(false);
      setRotation(0);
      return;
    }

    if (lastSpinNRef.current === spin.n) return;
    const wasNull = lastSpinNRef.current === null;
    lastSpinNRef.current = spin.n;

    if (wasNull) {
      let frame2 = 0;
      const frame1 = requestAnimationFrame(() => {
        frame2 = requestAnimationFrame(() => {
          setAnimate(true);
          setRotation((prev) => nextRotation(prev, spin.color));
        });
      });
      return () => {
        cancelAnimationFrame(frame1);
        cancelAnimationFrame(frame2);
      };
    }

    setAnimate(true);
    setRotation((prev) => nextRotation(prev, spin.color));
  }, [spin]);

  if (!spin) {
    return (
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-4 shadow-sm space-y-3">
        <p className="text-center text-sm font-medium text-muted-foreground">
          {isHost ? t("room.wheelLegend") : t("room.wheelReady")}
        </p>
        <ul className="grid grid-cols-1 gap-2">
          {COLORS.map((color) => (
            <li
              key={color}
              className="flex items-center gap-3 rounded-md border border-border/60 bg-background/60 px-3 py-2 text-sm"
            >
              <span
                className={cn(
                  "size-4 shrink-0 rounded-sm border border-zinc-900/20",
                  COLOR_CLASS[color],
                )}
              />
              <span className="font-medium text-card-foreground">
                {t(`categories.${CATEGORY[color]}`)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="flex w-full max-w-sm flex-col items-center gap-4">
      <div className="relative flex items-center justify-center pt-3">
        <div
          aria-hidden="true"
          className="absolute top-0 z-10 h-0 w-0 border-x-[10px] border-t-[16px] border-x-transparent border-t-foreground drop-shadow-xs"
        />

        <div className="relative size-48 sm:size-52 rounded-full border-2 border-border bg-card shadow-md overflow-hidden">
          <div
            className={cn(
              "relative size-full rounded-full",
              animate &&
                "transition-transform duration-[3000ms] ease-[cubic-bezier(0.15,0.85,0.25,1)] motion-reduce:transition-none",
            )}
            style={{ transform: `rotate(${rotation}deg)` }}
          >
            {COLORS.map((color, index) => (
              <div
                key={color}
                className={cn("absolute inset-0", COLOR_CLASS[color])}
                style={{
                  clipPath: "polygon(50% 50%, 13.5% 0%, 86.5% 0%)",
                  transform: `rotate(${index * SEGMENT_DEG}deg)`,
                }}
              />
            ))}
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="size-8 rounded-full border-2 border-border bg-card shadow-xs" />
            </div>
          </div>
        </div>
      </div>

      <div
        aria-live="polite"
        className="flex items-center gap-2.5 rounded-lg border border-border bg-card px-4 py-2 shadow-xs"
      >
        <span
          className={cn(
            "size-4 shrink-0 rounded-sm border border-zinc-900/20",
            COLOR_CLASS[spin.color],
          )}
        />
        <span className="text-xs uppercase tracking-wider text-muted-foreground">
          {t("room.currentCategory")}
        </span>
        <span className="text-sm font-bold text-card-foreground">
          {t(`categories.${CATEGORY[spin.color]}`)}
        </span>
      </div>
    </div>
  );
}
