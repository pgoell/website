/**
 * A song list laid out for looking through: by artist, with what it is made
 * of in numbers. Pure logic. Relative imports only, as in schema.ts.
 */

import type { Song } from "./types";

/** Sorted without a leading article: "The Cure" sits under C. */
const sortName = (name: string): string =>
  name.replace(/^(the|die|der|das)\s+/i, "").replace(/^[^\p{L}\p{N}]+/u, "");
const compare = (a: string, b: string): number =>
  sortName(a).localeCompare(sortName(b), "de", {
    sensitivity: "base",
    numeric: true,
  });

/** The songs by artist, each artist's by title. */
export const byArtist = <T extends Song>(songs: T[]): T[] =>
  [...songs].sort(
    (a, b) => compare(a.artist, b.artist) || compare(a.title, b.title),
  );

export interface ListStats {
  songs: number;
  artists: number;
  /** Every decade from the first to the last, also those without a song. */
  decades: { decade: number; songs: number }[];
  /** The artists with the most songs, those with more than one. */
  most: { artist: string; songs: number }[];
}

export function statsOf(songs: Song[], top = 5): ListStats {
  const artists = new Map<string, number>();
  const counts = new Map<number, number>();
  for (const { artist, year } of songs) {
    artists.set(artist, (artists.get(artist) ?? 0) + 1);
    const decade = Math.floor(year / 10) * 10;
    counts.set(decade, (counts.get(decade) ?? 0) + 1);
  }
  const decades: ListStats["decades"] = [];
  if (counts.size > 0)
    for (
      let decade = Math.min(...counts.keys());
      decade <= Math.max(...counts.keys());
      decade += 10
    )
      decades.push({ decade, songs: counts.get(decade) ?? 0 });
  return {
    songs: songs.length,
    artists: artists.size,
    decades,
    most: [...artists]
      .filter(([, n]) => n > 1)
      .sort((a, b) => b[1] - a[1] || compare(a[0], b[0]))
      .slice(0, top)
      .map(([artist, n]) => ({ artist, songs: n })),
  };
}
