"use client";

import { useEffect, useState } from "react";
import type { RoomView } from "@/lib/bingo/types";

/** How long the guesses stand alone, and then the song without a verdict. */
const GUESSES_MS = 2500;
const SONG_MS = 2000;

/** The steps of a reveal: all guesses, then the song, then who was right. */
export type Stage = "guesses" | "song" | "done";

/**
 * Shows a reveal step by step: the room as it may be seen now. Whoever comes
 * in after the reveal sees all of it at once.
 */
export function useStage(room: RoomView | null): {
  room: RoomView | null;
  stage: Stage;
} {
  const n = room?.spin?.n ?? null;
  const hidden = room?.song === "hidden";
  // The last spin seen while its song was a secret, and how far its reveal is.
  const [watched, setWatched] = useState<number | null>(null);
  const [step, setStep] = useState<{ n: number; stage: Stage } | null>(null);

  useEffect(() => {
    if (hidden) setWatched(n);
  }, [hidden, n]);

  // The guesses show first, so the cover has time to come before the song.
  const cover = room?.cover;
  useEffect(() => {
    if (cover) new Image().src = cover;
  }, [cover]);

  const running = Boolean(room?.song) && !hidden && watched === n;
  useEffect(() => {
    if (!running || n === null) return;
    const timers = [
      setTimeout(() => setStep({ n, stage: "song" }), GUESSES_MS),
      setTimeout(() => setStep({ n, stage: "done" }), GUESSES_MS + SONG_MS),
    ];
    return () => timers.forEach(clearTimeout);
  }, [running, n]);

  const stage = !running ? "done" : step?.n === n ? step.stage : "guesses";
  if (!room || stage === "done") return { room, stage };
  return {
    stage,
    room: {
      ...room,
      song: stage === "guesses" ? "hidden" : room.song,
      players: room.players.map((p) => ({
        ...p,
        points: p.points - (p.right ? 1 : 0),
        right: null,
        closest: false,
        appeal: null,
        mark: null,
      })),
      pick: null,
      me: room.me && { ...room.me, open: [] },
    },
  };
}
