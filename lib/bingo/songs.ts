/**
 * The song list (`songs.json`, written by `scripts/bingo/songs.ts`) and the
 * draw from it. Relative imports only, as in schema.ts.
 */

import list from "./songs.json";
import type { Genre, Song } from "./types";

type Listed = Song & { id: string; genre: string };
const SONGS = list as Listed[];

/** The song with this Spotify track id. */
export const songOf = (id: string): Song | null => {
  const found = SONGS.find((song) => song.id === id);
  return found
    ? { title: found.title, artist: found.artist, year: found.year }
    : null;
};

/**
 * A song of these genres the room has not heard, as its Spotify track id.
 * Once every one has played, any of them may come again.
 */
export function drawSong(
  genres: Genre[],
  played: string[],
  random: () => number = Math.random,
): string {
  const pool = SONGS.filter((song) => genres.includes(song.genre as Genre));
  const fresh = pool.filter((song) => !played.includes(song.id));
  const from = fresh.length > 0 ? fresh : pool;
  return (from[Math.floor(random() * from.length)] as Listed).id;
}
