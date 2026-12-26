/** What to tell about a round once it is over. Pure logic, no React. */

import type { Heard, Song } from "./types";

/** The seats that share a best count. */
export interface Best {
  seats: number[];
  count: number;
}

export interface RoundSummary {
  most: Best | null;
  /** The most right guesses in a row, from two on. */
  streak: Best | null;
  fastest: { seat: number; ms: number; song: Song } | null;
  nobody: Song[];
  /** Songs all of several players got. */
  everybody: Song[];
}

const best = (counts: number[], least: number): Best | null => {
  const count = Math.max(0, ...counts);
  return count < least
    ? null
    : { count, seats: counts.flatMap((c, seat) => (c === count ? seat : [])) };
};

/** `heard` as the room has it, latest first, for this many players. */
export function summarize(heard: Heard[], players: number): RoundSummary {
  const seats = Array.from({ length: players }, (_, seat) => seat);
  const songs = heard
    .flatMap(({ song, ...spin }) => (song ? { ...spin, song } : []))
    .reverse();
  const longest = (seat: number) => {
    let run = 0;
    return Math.max(
      0,
      ...heard.map(({ right }) => {
        run = right.includes(seat) ? run + 1 : 0;
        return run;
      }),
    );
  };
  const [fastest] = songs
    .flatMap(({ fastest: first, song }) => (first ? { ...first, song } : []))
    .sort((a, b) => a.ms - b.ms);
  return {
    most: best(
      seats.map((seat) => heard.filter((h) => h.right.includes(seat)).length),
      1,
    ),
    streak: best(seats.map(longest), 2),
    fastest: fastest ?? null,
    nobody: songs.filter((s) => s.right.length === 0).map((s) => s.song),
    everybody: songs
      .filter((s) => s.all && s.right.length > 1)
      .map((s) => s.song),
  };
}
