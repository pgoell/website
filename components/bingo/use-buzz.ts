"use client";

import { useEffect, useRef } from "react";
import type { RoomView } from "@/lib/bingo/types";

/** Android phones only: Safari has no vibration. */
const buzz = (pattern: number | number[]) => navigator.vibrate?.(pattern);

/** Lets the phone tell what happens while nobody looks at it. */
export function useBuzz(room: RoomView | null, party: boolean) {
  const n = room?.spin?.n ?? null;
  const canMark = room?.song != null && room.me?.canMark === true;
  const near = room?.players.filter((p) => p.needs.length > 0).length ?? null;
  const was = useRef<{ n: number | null; near: number } | null>(null);

  useEffect(() => {
    if (near === null) return;
    if (was.current && n !== null && n !== was.current.n) buzz(60);
    else if (was.current && near > was.current.near) buzz([30, 50, 30, 50, 30]);
    was.current = { n, near };
  }, [n, near]);

  useEffect(() => {
    if (canMark) buzz([80, 60, 80]);
  }, [canMark]);

  useEffect(() => {
    if (party) buzz([200, 80, 200, 80, 500]);
  }, [party]);

  const revealIn = room?.revealIn ?? null;
  useEffect(() => {
    if (revealIn === null) return;
    const timers = [3000, 2000, 1000]
      .filter((left) => left < revealIn)
      .map((left) => setTimeout(() => buzz(30), revealIn - left));
    return () => timers.forEach(clearTimeout);
  }, [revealIn]);
}
