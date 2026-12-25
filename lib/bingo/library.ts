/**
 * The song lists in Postgres, as the editor reads and changes them. Server
 * only. Relative imports only, as in schema.ts.
 */

import type { Sql } from "postgres";
import {
  GENRE_NAME_MAX,
  type Genre,
  type Library,
  type LibraryAction,
  type LibrarySong,
} from "./types";

export async function readLibrary(sql: Sql): Promise<Library> {
  const genres = await sql<Genre[]>`
    SELECT id, name FROM bingo.genre ORDER BY created_at, id`;
  const songs = await sql<LibrarySong[]>`
    SELECT id, title, artist, year, array_agg(genre_id) AS genres
    FROM bingo.song JOIN bingo.song_genre ON song_id = id
    GROUP BY id ORDER BY year, artist, title`;
  return { genres: [...genres], songs: [...songs] };
}

const text = (raw: unknown, max: number): string | null => {
  if (typeof raw !== "string") return null;
  const clean = raw.trim();
  return clean.length >= 1 && clean.length <= max ? clean : null;
};

/** A change from a request body, or null when it is not one. */
export function parseLibraryAction(body: unknown): LibraryAction | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  const id = text(b.id, 40);
  const name = text(b.name, GENRE_NAME_MAX);
  const genre = text(b.genre, 40);
  if (b.type === "addSong" || b.type === "editSong") {
    const title = text(b.title, 200);
    const artist = text(b.artist, 200);
    const year = b.year;
    if (
      !id ||
      !/^[A-Za-z0-9]+$/.test(id) ||
      !title ||
      !artist ||
      typeof year !== "number" ||
      !Number.isInteger(year) ||
      year < 1900 ||
      year > 2100
    )
      return null;
    if (b.type === "editSong")
      return { type: "editSong", id, title, artist, year };
    return genre ? { type: "addSong", id, title, artist, year, genre } : null;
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
  try {
    await sql.begin(async (tx) => {
      if (action.type === "addSong") {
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
