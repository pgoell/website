/** Where the guessed years go on a line. Pure logic, no React. */

import { yearOf } from "./answer";
import { CATEGORY, type Color, type PlayerView } from "./types";

/** One year and who said it. Positions are in percent of the line. */
export interface Point {
  year: number;
  names: string[];
  right: boolean | null;
  at: number;
  /** Where the names stand, centred, so that they stay on the line's width. */
  label: number;
  /** The names stand this many rows up, so that none cover others. */
  row: number;
}

/** The line covers at least this many years. */
const SPAN = 10;
/** How wide a letter of a name is, and the most a label takes, in percent. */
const LETTER = 2.4;
const WIDEST = 44;

/**
 * The guesses of everyone who had to name a year, and where the right one is
 * once it may show. Null when nobody named one.
 */
export function timeline(
  players: Pick<PlayerView, "name" | "answer" | "joker" | "right">[],
  color: Color,
  year: number | null,
): { points: Point[]; at: number | null } | null {
  const said = new Map<number, { names: string[]; right: boolean | null }>();
  for (const player of players) {
    const category = CATEGORY[player.joker ?? color];
    const guess =
      category === "year" || category === "yearRange"
        ? yearOf(player.answer ?? "")
        : null;
    if (guess === null) continue;
    const same = said.get(guess);
    said.set(guess, {
      names: [...(same?.names ?? []), player.name],
      right: same?.right || player.right,
    });
  }
  if (said.size === 0) return null;

  const years = [...said.keys(), ...(year === null ? [] : [year])];
  const first = Math.min(...years);
  const span = Math.max(SPAN, Math.max(...years) - first);
  const from = (first + Math.max(...years) - span) / 2;
  // Some room at both ends, for the dots and the years under them.
  const place = (y: number) => 6 + ((y - from) / span) * 88;

  const ends: number[] = [];
  const points = [...said.entries()]
    .sort(([a], [b]) => a - b)
    .map(([guess, { names, right }]) => {
      const width = Math.min(
        WIDEST,
        `${names.join(", ")} ${guess}`.length * LETTER + 2,
      );
      const at = place(guess);
      const label = Math.min(100 - width / 2, Math.max(width / 2, at));
      const left = label - width / 2;
      const free = ends.findIndex((end) => end <= left);
      const row = free < 0 ? ends.length : free;
      ends[row] = label + width / 2;
      return { year: guess, names, right, at, label, row };
    });
  return { points, at: year === null ? null : place(year) };
}
