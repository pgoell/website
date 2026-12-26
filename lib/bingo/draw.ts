/**
 * Which song a spin plays: one that fits the difficulty the host chose, and
 * that the host's evenings have not had yet. Pure logic. Relative imports
 * only, as in schema.ts.
 */

import type { Color, Level } from "./types";

/** How often a song was asked for a colour, and how often it was got. */
export interface Result {
  color: Color;
  asked: number;
  got: number;
}

export interface Candidate {
  id: string;
  artist: string;
  year: number;
  /** This room has had it. */
  played: boolean;
  /** The day the host last played it in any room, as YYYY-MM-DD. */
  last: string | null;
  results: Result[];
}

interface Tally {
  asked: number;
  surplus: number;
}

// How many answers an estimate needs before it outweighs the broader one.
const DECADE_WEIGHT = 20;
const ARTIST_WEIGHT = 8;
const SONG_WEIGHT = 4;

/**
 * How easy each song is: right answers above (or below) what is usual for the
 * colours it was asked for, per answer. A song with few answers or none leans
 * on its artist's songs, and those on their decade's.
 */
export function easeOf(songs: Candidate[]): Map<string, number> {
  const usual = new Map<Color, { asked: number; got: number }>();
  for (const { color, asked, got } of songs.flatMap((s) => s.results)) {
    const sum = usual.get(color) ?? { asked: 0, got: 0 };
    usual.set(color, { asked: sum.asked + asked, got: sum.got + got });
  }
  const tally = (song: Candidate): Tally => {
    let asked = 0;
    let surplus = 0;
    for (const r of song.results) {
      const all = usual.get(r.color);
      asked += r.asked;
      surplus += r.got - (all?.asked ? (r.asked * all.got) / all.asked : 0);
    }
    return { asked, surplus };
  };
  const decade = (song: Candidate) => Math.floor(song.year / 10);
  const sums = <K>(keyOf: (song: Candidate) => K) => {
    const by = new Map<K, Tally>();
    for (const song of songs) {
      const one = tally(song);
      const sum = by.get(keyOf(song)) ?? { asked: 0, surplus: 0 };
      by.set(keyOf(song), {
        asked: sum.asked + one.asked,
        surplus: sum.surplus + one.surplus,
      });
    }
    return by;
  };
  const decades = sums(decade);
  const artists = sums((song) => song.artist);
  const blend = (own: Tally | undefined, weight: number, broader: number) =>
    ((own?.surplus ?? 0) + weight * broader) / ((own?.asked ?? 0) + weight);
  return new Map(
    songs.map((song) => {
      const byDecade = blend(decades.get(decade(song)), DECADE_WEIGHT, 0);
      const byArtist = blend(artists.get(song.artist), ARTIST_WEIGHT, byDecade);
      return [song.id, blend(tally(song), SONG_WEIGHT, byArtist)];
    }),
  );
}

/**
 * The song to play, or null when there is none to choose from. "easy" and
 * "hard" are the easier and the harder half. Within them come first the songs
 * the host never had, then those from the evening longest ago.
 */
export function drawSong(
  songs: Candidate[],
  level: Level,
  random: () => number = Math.random,
): string | null {
  let pool = songs;
  if (level !== "mixed" && songs.length > 0) {
    const ease = easeOf(songs);
    const sorted = [...ease.values()].sort((a, b) => a - b);
    const middle = sorted[Math.floor(sorted.length / 2)] as number;
    pool = songs.filter((song) => {
      const own = ease.get(song.id) as number;
      return level === "easy" ? own >= middle : own <= middle;
    });
  }
  const turn = (song: Candidate) => `${song.played ? 1 : 0}${song.last ?? ""}`;
  const next = pool.map(turn).sort()[0];
  const first = pool.filter((song) => turn(song) === next);
  return first[Math.floor(random() * first.length)]?.id ?? null;
}
