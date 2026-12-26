/**
 * The rules for the song lists that a machine can check: the original
 * recording, and each song once. Pure logic. Relative imports only, as in
 * schema.ts.
 */

import type { Song } from "./types";

// Spotify names a version in brackets or after a dash: "Hello - Live at …".
const PART = /\(([^)]*)\)|\[([^\]]*)\]|\s[-–]\s(.*)$/g;
const OTHER_VERSION =
  /\b(live|remix|mix|karaoke|cover|instrumental|acoustic|demo|tribute|sped up|slowed|re-?recorded|taylor's version|originally performed)\b/i;
const SAME_RECORDING =
  /^(feat\.?|ft\.?|with|from)\s|\b(remaster(ed)?|radio edit|single version|album version|original mix|original version|mono|stereo)\b/i;

const parts = (title: string): string[] =>
  [...title.matchAll(PART)].map((m) => (m[1] ?? m[2] ?? m[3] ?? "").trim());

/** A live take, remix, cover or new recording, going by its Spotify title. */
export const isOtherVersion = (title: string): boolean =>
  parts(title).some(
    (part) => !SAME_RECORDING.test(part) && OTHER_VERSION.test(part),
  );

/** The title without what Spotify adds, such as "- Remastered 2011". */
export const cleanTitle = (title: string): string =>
  title
    .replace(PART, (whole, a, b, c) =>
      SAME_RECORDING.test((a ?? b ?? c ?? "").trim()) ? "" : whole,
    )
    .trim() || title;

const plain = (text: string): string =>
  text
    .normalize("NFD")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^\p{L}\p{N}]+/gu, "");

/** One key for a song, whichever of its Spotify tracks it is. */
export const songKey = (song: Pick<Song, "title" | "artist">): string =>
  `${plain(song.artist)}/${plain(cleanTitle(song.title))}`;

/** The track id in a pasted Spotify link, or null when it is not one. */
export const linkedTrack = (text: string): string | null =>
  text.match(
    /(?:open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/|spotify:track:)([A-Za-z0-9]{22})/,
  )?.[1] ?? null;

/** The playlist id in a pasted Spotify link, or null when it is not one. */
export const linkedPlaylist = (text: string): string | null =>
  text.match(
    /(?:open\.spotify\.com\/(?:intl-[a-z]+\/)?playlist\/|spotify:playlist:)([A-Za-z0-9]{22})/,
  )?.[1] ?? null;
