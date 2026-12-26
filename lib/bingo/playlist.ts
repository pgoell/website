/**
 * Turning a Spotify playlist into songs a bingo room can play: clean titles,
 * original years from our lists where we know the song, no duplicates or
 * episodes. Pure logic, no React. Relative imports only, as in schema.ts.
 */

import { cleanTitle, songKey } from "./rules";
import type { PlaylistSong, PlaylistView, RoomPlaylist, Song } from "./types";

/** Cap how many playlist pages (100 items each) a single room loads. */
export const PLAYLIST_PAGES_MAX = 5;
export const PLAYLIST_SONGS_MAX = 500;

export interface RawSpotifyTrack {
  id?: string | null;
  type?: string | null;
  name?: string | null;
  is_local?: boolean;
  is_playable?: boolean;
  artists?: { name?: string | null }[] | null;
  album?: {
    release_date?: string | null;
    images?: { url?: string | null }[] | null;
  } | null;
}

export interface RawPlaylistEntry {
  is_local?: boolean;
  /** Spotify's `/items` endpoint puts the track under `item`; legacy uses `track`. */
  item?: RawSpotifyTrack | null;
  track?: RawSpotifyTrack | null;
}

export interface KnownSong extends Song {
  id: string;
  cover?: string | null;
}

/**
 * Turns Spotify playlist entries into playable bingo songs. Matches against
 * `known` (our curated `bingo.song` rows) by track id or normalized song key
 * so known songs keep their verified original release year.
 */
export function normalizePlaylistSongs(
  entries: readonly RawPlaylistEntry[],
  known: readonly KnownSong[],
): PlaylistSong[] {
  const byId = new Map<string, KnownSong>();
  const byKey = new Map<string, KnownSong>();
  for (const song of known) {
    byId.set(song.id, song);
    const key = songKey(song);
    if (!byKey.has(key)) byKey.set(key, song);
  }

  const seen = new Set<string>();
  const songs: PlaylistSong[] = [];

  for (const entry of entries) {
    if (songs.length >= PLAYLIST_SONGS_MAX) break;
    if (entry.is_local) continue;
    const track = entry.item ?? entry.track;
    if (!track || track.is_local || track.is_playable === false) continue;
    if (track.type && track.type !== "track") continue;

    const id = track.id?.trim();
    const rawTitle = track.name?.trim();
    const rawArtist = track.artists?.[0]?.name?.trim();
    if (!id || !rawTitle || !rawArtist) continue;

    const title = cleanTitle(rawTitle);
    const key = songKey({ artist: rawArtist, title });
    if (seen.has(key)) continue;

    const matched = byId.get(id) ?? byKey.get(key);
    const trackCover = track.album?.images?.[0]?.url ?? null;

    if (matched) {
      const matchedKey = songKey(matched);
      if (seen.has(matchedKey)) continue;
      seen.add(key);
      seen.add(matchedKey);
      songs.push({
        id,
        title: matched.title,
        artist: matched.artist,
        year: matched.year,
        cover: trackCover ?? matched.cover ?? null,
        known: true,
      });
      continue;
    }

    const match = track.album?.release_date?.match(/^(\d{4})/);
    const year = match ? Number(match[1]) : Number.NaN;
    if (!Number.isInteger(year) || year < 1900 || year > 2100) continue;

    seen.add(key);
    songs.push({
      id,
      title,
      artist: rawArtist,
      year,
      cover: trackCover,
      known: false,
    });
  }

  return songs;
}

/** The songs of a playlist that fit the chosen decades (empty means all). */
export function matchingPlaylistSongs(
  playlist: RoomPlaylist,
  decades: readonly number[],
): PlaylistSong[] {
  if (decades.length === 0) return playlist.songs;
  return playlist.songs.filter((song) =>
    decades.includes(Math.floor(song.year / 10) * 10),
  );
}

/** The summary of a loaded playlist that everyone in the room sees. */
export function playlistView(playlist: RoomPlaylist): PlaylistView {
  const decades = [
    ...new Set(playlist.songs.map((song) => Math.floor(song.year / 10) * 10)),
  ].sort((a, b) => a - b);
  return {
    id: playlist.id,
    name: playlist.name,
    decades,
    known: playlist.songs.filter((song) => song.known).length,
    total: playlist.songs.length,
  };
}
