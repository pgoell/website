/**
 * The song lists in Postgres, as the editor reads and changes them. Server
 * only. Relative imports only, as in schema.ts.
 */

import type { Sql } from "postgres";
import { isOtherVersion, songKey } from "./rules";
import {
  GENRE_NAME_MAX,
  type Genre,
  type Library,
  type LibraryAction,
  type LibrarySong,
  NAME_MAX,
  type Song,
  SUGGESTIONS_MAX,
  type Suggestion,
  type SuggestRequest,
} from "./types";

/** The lists as an admin or as anyone else reads them. */
export async function readLibrary(sql: Sql, admin: boolean): Promise<Library> {
  const genres = await sql<Genre[]>`
    SELECT id, name FROM bingo.genre ORDER BY created_at, id`;
  const songs = await sql<LibrarySong[]>`
    SELECT id, title, artist, year, array_agg(genre_id) AS genres,
      coalesce((SELECT sum(asked) FROM bingo.result WHERE song_id = id), 0)::int
        AS asked,
      coalesce((SELECT sum(got) FROM bingo.result WHERE song_id = id), 0)::int
        AS got
    FROM bingo.song JOIN bingo.song_genre ON song_id = id
    GROUP BY id ORDER BY year, artist, title`;
  const suggestions = admin
    ? await sql<(Suggestion & { rejected: boolean })[]>`
        SELECT n, song_id AS id, title, artist, year, by,
          ARRAY(SELECT id FROM bingo.genre WHERE id = ANY(genres)
            ORDER BY created_at, id) AS genres,
          rejected_at IS NOT NULL AS rejected
        FROM bingo.suggestion ORDER BY rejected_at DESC, n`
    : [];
  const which = (no: boolean): Suggestion[] =>
    suggestions
      .filter((s) => s.rejected === no)
      .map(({ rejected: _, ...suggestion }) => suggestion);
  return {
    admin,
    genres: [...genres],
    songs: [...songs],
    suggestions: which(false),
    rejected: which(true),
  };
}

const text = (raw: unknown, max: number): string | null => {
  if (typeof raw !== "string") return null;
  const clean = raw.trim();
  return clean.length >= 1 && clean.length <= max ? clean : null;
};

/** The title, artist and year of a body, or null when one is off. */
function songOf(b: Record<string, unknown>) {
  const title = text(b.title, 200);
  const artist = text(b.artist, 200);
  const year = b.year;
  return title &&
    artist &&
    typeof year === "number" &&
    Number.isInteger(year) &&
    year >= 1900 &&
    year <= 2100
    ? { title, artist, year }
    : null;
}

const trackId = (raw: unknown): string | null => {
  const id = text(raw, 40);
  return id && /^[A-Za-z0-9]+$/.test(id) ? id : null;
};

/** A suggestion from a request body, or null when it is not one. */
export function parseSuggestion(body: unknown): SuggestRequest | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  const id = trackId(b.id);
  const genre = text(b.genre, 40);
  const by = text(b.by, NAME_MAX);
  const song = songOf(b);
  return id && genre && by && song ? { id, genre, by, ...song } : null;
}

/** Whether the lists (or the suggestions) have this song as another track. */
async function isTwin(
  sql: Sql,
  song: Song & { id: string },
  waiting = false,
): Promise<boolean> {
  const others = await sql<Song[]>`
    SELECT title, artist, year FROM bingo.song WHERE id <> ${song.id}
    UNION ALL
    SELECT title, artist, year FROM bingo.suggestion
    WHERE ${waiting} AND song_id <> ${song.id}`;
  const key = songKey(song);
  return others.some((other) => songKey(other) === key);
}

/**
 * Keeps a suggestion for the admins. False when it breaks a rule (`rules.ts`),
 * the song is on that list, suggested for it already or was rejected, the list
 * is gone, or too many wait.
 */
export async function suggest(sql: Sql, ask: SuggestRequest): Promise<boolean> {
  if (isOtherVersion(ask.title) || (await isTwin(sql, ask, true))) return false;
  const [row] = await sql`
    INSERT INTO bingo.suggestion
      (song_id, title, artist, year, genre_id, genres, by)
    SELECT ${ask.id}, ${ask.title}, ${ask.artist}, ${ask.year}, id, ARRAY[id],
      ${ask.by}
    FROM bingo.genre
    WHERE id = ${ask.genre}
      AND (SELECT count(*) FROM bingo.suggestion
        WHERE rejected_at IS NULL AND NOT ours)
        < ${SUGGESTIONS_MAX}
      AND NOT EXISTS (
        SELECT 1 FROM bingo.suggestion
        WHERE song_id = ${ask.id} AND rejected_at IS NOT NULL)
      AND NOT EXISTS (
        SELECT 1 FROM bingo.song_genre
        WHERE song_id = ${ask.id} AND genre_id = ${ask.genre})
    ON CONFLICT DO NOTHING
    RETURNING n`;
  return row !== undefined;
}

/** A change from a request body, or null when it is not one. */
export function parseLibraryAction(body: unknown): LibraryAction | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  const id = text(b.id, 40);
  const name = text(b.name, GENRE_NAME_MAX);
  const genre = text(b.genre, 40);
  const n = Number.isInteger(b.n) ? (b.n as number) : null;
  if (b.type === "rejectSuggestion" || b.type === "restoreSuggestion")
    return n === null ? null : { type: b.type, n };
  if (b.type === "acceptSuggestion") {
    const song = songOf(b);
    const genres = Array.isArray(b.genres)
      ? b.genres.map((g) => text(g, 40)).filter((g) => g !== null)
      : [];
    return n === null || genres.length === 0 || !song
      ? null
      : { type: "acceptSuggestion", n, genres, ...song };
  }
  if (b.type === "acceptSuggestions")
    return Array.isArray(b.ns) && b.ns.every(Number.isInteger)
      ? { type: "acceptSuggestions", ns: b.ns }
      : null;
  if (b.type === "addSong" || b.type === "editSong") {
    const song = songOf(b);
    const track = trackId(b.id);
    if (!track || !song) return null;
    if (b.type === "editSong") return { type: "editSong", id: track, ...song };
    return genre ? { type: "addSong", id: track, genre, ...song } : null;
  }
  if (b.type === "listSong")
    return id && genre && typeof b.on === "boolean"
      ? { type: "listSong", id, genre, on: b.on }
      : null;
  if (b.type === "removeGenre") return id ? { type: b.type, id } : null;
  if (b.type === "addGenre") return name ? { type: "addGenre", name } : null;
  if (b.type === "renameGenre")
    return id && name ? { type: "renameGenre", id, name } : null;
  return null;
}

/** A list's id from its name: "Soul & Disco" is "soul-disco". */
const slug = (name: string): string =>
  name
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "list";

/** Songs on no list are gone. */
const ORPHANS = `
  DELETE FROM bingo.song
  WHERE NOT EXISTS (SELECT 1 FROM bingo.song_genre WHERE song_id = id)`;

/** Makes the change. False when the database's rules forbid it. */
export async function changeLibrary(
  sql: Sql,
  action: LibraryAction,
): Promise<boolean> {
  if (action.type === "addSong" && (await isTwin(sql, action))) return false;
  if (action.type === "acceptSuggestion") {
    const [asked] = await sql<{ id: string }[]>`
      SELECT song_id AS id FROM bingo.suggestion WHERE n = ${action.n}`;
    if (asked && (await isTwin(sql, { ...action, id: asked.id }))) return false;
  }
  try {
    await sql.begin(async (tx) => {
      if (action.type === "rejectSuggestion")
        await tx`
          UPDATE bingo.suggestion SET rejected_at = now() WHERE n = ${action.n}`;
      else if (action.type === "restoreSuggestion")
        await tx`
          UPDATE bingo.suggestion SET rejected_at = NULL WHERE n = ${action.n}`;
      else if (action.type === "acceptSuggestion") {
        const [asked] = await tx<{ id: string }[]>`
          DELETE FROM bingo.suggestion WHERE n = ${action.n}
          RETURNING song_id AS id`;
        if (!asked) return;
        // The admin's corrections win, also over a song the lists had.
        await tx`
          INSERT INTO bingo.song (id, title, artist, year)
          VALUES (${asked.id}, ${action.title}, ${action.artist},
            ${action.year})
          ON CONFLICT (id) DO UPDATE SET title = excluded.title,
            artist = excluded.artist, year = excluded.year`;
        for (const genre of action.genres)
          await tx`
            INSERT INTO bingo.song_genre (song_id, genre_id)
            VALUES (${asked.id}, ${genre}) ON CONFLICT DO NOTHING`;
      } else if (action.type === "acceptSuggestions") {
        const asked = await tx<(Song & { n: number; id: string })[]>`
          SELECT n, song_id AS id, title, artist, year FROM bingo.suggestion
          WHERE n = ANY(${action.ns}) AND rejected_at IS NULL
            AND EXISTS (SELECT 1 FROM bingo.genre WHERE id = ANY(genres))
          ORDER BY n FOR UPDATE`;
        const songs = await tx<(Song & { id: string })[]>`
          SELECT id, title, artist, year FROM bingo.song`;
        // The track each song of the lists is known by.
        const known = new Map(songs.map((song) => [songKey(song), song.id]));
        const fresh = asked.filter((song) => {
          const key = songKey(song);
          if (!known.has(key)) known.set(key, song.id);
          return known.get(key) === song.id;
        });
        await tx`
          WITH picked AS (
            DELETE FROM bingo.suggestion WHERE n = ANY(${fresh.map((s) => s.n)})
            RETURNING song_id, title, artist, year, genres
          ), added AS (
            INSERT INTO bingo.song (id, title, artist, year)
            SELECT DISTINCT ON (song_id) song_id, title, artist, year FROM picked
            ON CONFLICT (id) DO NOTHING
          )
          INSERT INTO bingo.song_genre (song_id, genre_id)
          SELECT DISTINCT song_id, genre.id FROM picked
          JOIN bingo.genre ON genre.id = ANY(picked.genres)
          ON CONFLICT DO NOTHING`;
      } else if (action.type === "addSong") {
        // An admin adds it after all: it no longer counts as rejected.
        await tx`
          DELETE FROM bingo.suggestion
          WHERE song_id = ${action.id} AND rejected_at IS NOT NULL`;
        await tx`
          INSERT INTO bingo.song (id, title, artist, year)
          VALUES (${action.id}, ${action.title}, ${action.artist},
            ${action.year})
          ON CONFLICT (id) DO NOTHING`;
        await tx`
          INSERT INTO bingo.song_genre (song_id, genre_id)
          VALUES (${action.id}, ${action.genre}) ON CONFLICT DO NOTHING`;
      } else if (action.type === "editSong")
        await tx`
          UPDATE bingo.song
          SET title = ${action.title}, artist = ${action.artist},
            year = ${action.year}
          WHERE id = ${action.id}`;
      else if (action.type === "listSong" && action.on)
        await tx`
          INSERT INTO bingo.song_genre (song_id, genre_id)
          VALUES (${action.id}, ${action.genre}) ON CONFLICT DO NOTHING`;
      else if (action.type === "listSong") {
        await tx`
          DELETE FROM bingo.song_genre
          WHERE song_id = ${action.id} AND genre_id = ${action.genre}`;
        await tx.unsafe(ORPHANS);
      } else if (action.type === "addGenre")
        await tx`
          INSERT INTO bingo.genre (id, name)
          VALUES (${slug(action.name)}, ${action.name})`;
      else if (action.type === "renameGenre")
        await tx`
          UPDATE bingo.genre SET name = ${action.name} WHERE id = ${action.id}`;
      else {
        await tx`DELETE FROM bingo.genre WHERE id = ${action.id}`;
        await tx.unsafe(ORPHANS);
      }
    });
    return true;
  } catch (err) {
    // A list name that is taken, or a list or song that is not there.
    const code = (err as { code?: string }).code;
    if (code === "23505" || code === "23503") return false;
    throw err;
  }
}
