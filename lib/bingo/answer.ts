/**
 * Checks a typed guess against the song, by what the colour asks for. Pure
 * logic. Relative imports only, as in schema.ts.
 */

import { CATEGORY, type Color, type Song } from "./types";

/** Lower case, no accents, no leading article, letters and digits only. */
const plain = (text: string): string =>
  text
    .normalize("NFD")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/^\s*(the|der|die|das)\s+/, "")
    .replace(/[^a-z0-9]+/g, "");

/** How many letters to add, drop or swap to turn one word into the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        (next[j - 1] as number) + 1,
        (row[j] as number) + 1,
        (row[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return row[b.length] as number;
}

/** The same words, give or take a typo in every five letters. */
function sameText(guess: string, right: string): boolean {
  const a = plain(guess);
  const b = plain(right);
  if (!a || !b) return false;
  return distance(a, b) <= Math.floor(b.length / 5);
}

/**
 * The ways to write a title that count: with the words in brackets, without
 * them, or those words alone, as in "I Got You (I Feel Good)".
 */
const titles = (title: string): string[] => [
  title,
  title.replace(/\(.*?\)/g, ""),
  ...[...title.matchAll(/\((.*?)\)/g)].map((m) => m[1] as string),
];

/** Last words that name no act by themselves: "Boys", not "Jackson". */
const GENERIC =
  /^(band|boys|brothers|club|division|gang|girls|house|machine|mafia|order|people|project|revival|sisters)$/i;

/**
 * The act as written, one of its names, as in "Macklemore & Ryan Lewis" or
 * "Rihanna feat. Jay-Z", or the last name alone, as in "Michael Jackson".
 */
const artists = (artist: string): string[] => {
  const names = artist.split(
    /\s*[&,]\s*|\s+\(?(?:and|und|x|vs|feat|ft|featuring)\b\.?\s*/i,
  );
  const last = names
    .map((name) => name.trim().split(/\s+/))
    .filter((words) => words.length > 1)
    .map((words) => words.at(-1) as string)
    .filter((word) => word.length >= 4 && !GENERIC.test(word));
  return [artist, ...names, ...last];
};

/**
 * A year from a guess: "1984", "84", "80s" or "'07". Null when it is none. Two
 * digits mean the latest such year that is not still to come.
 */
export function yearOf(
  guess: string,
  now = new Date().getFullYear(),
): number | null {
  const digits = guess.replace(/\D/g, "");
  if (digits.length === 4) return Number(digits);
  if (digits.length !== 2) return null;
  const year = Math.floor(now / 100) * 100 + Number(digits);
  return year > now ? year - 100 : year;
}

/** Whether the guess is right for the colour of the spin. */
export function isRight(color: Color, guess: string, song: Song): boolean {
  const category = CATEGORY[color];
  if (category === "artist")
    return artists(song.artist).some((name) => sameText(guess, name));
  if (category === "title")
    return titles(song.title).some((title) => sameText(guess, title));
  const year = yearOf(guess);
  if (year === null) return false;
  if (category === "year") return year === song.year;
  if (category === "yearRange") return Math.abs(year - song.year) <= 3;
  return Math.floor(year / 10) === Math.floor(song.year / 10);
}
