/**
 * Hints for a song nobody seems to know. Pure logic. Relative imports only, as
 * in schema.ts.
 */

import { CATEGORY, type Color, type Hint, type Song } from "./types";

/**
 * A name with its letters covered, but for the first; `more` opens the first
 * of every word, or the second of a single word.
 */
const cover = (name: string, more: boolean): string => {
  const words = name.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
  let at = 0;
  return name.replace(/[\p{L}\p{N}]+/gu, (word) => {
    const letters = [...word];
    const shown =
      words === 1 && more
        ? Math.min(2, letters.length - 1)
        : at === 0 || more
          ? 1
          : 0;
    at += 1;
    return (
      letters.slice(0, shown).join("") + "•".repeat(letters.length - shown)
    );
  });
};

/**
 * The hint for a colour after `step` waits (1 or 2). The second says more,
 * except for a decade, where it would be the answer. `n` is the number of the
 * spin: it decides whether two decades are the right one and the one before
 * or after, the same on every screen.
 */
export function hintFor(
  color: Color,
  song: Song,
  step: number,
  n: number,
  now = new Date().getFullYear(),
): Hint {
  const category = CATEGORY[color];
  if (category === "title")
    // Without the part in brackets, unless that is all there is.
    return {
      letters: cover(
        song.title.replace(/\s*\(.*?\)\s*/g, " ").trim() || song.title,
        step > 1,
      ),
    };
  if (category === "artist") return { letters: cover(song.artist, step > 1) };

  const decade = Math.floor(song.year / 10) * 10;
  if (category === "decade" || (category === "yearRange" && step === 1)) {
    const before = decade + 10 > now || (decade > 1950 && n % 2 === 0);
    const from = before ? decade - 10 : decade;
    return { from, to: from + 19 };
  }
  if (category === "yearRange" || step === 1)
    return { from: decade, to: decade + 9 };
  const half = song.year % 10 < 5 ? decade : decade + 5;
  return { from: half, to: half + 4 };
}
