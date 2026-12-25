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
    SELECT id, title, artist, year, genre FROM bingo.song
    ORDER BY year, artist, title`;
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
  if (b.type === "addSong" || b.type === "editSong") {
    const title = text(b.title, 200);
    const artist = text(b.artist, 200);
    const genre = text(b.genre, 40);
    const year = b.year;
    if (
      !id ||
      !/^[A-Za-z0-9]+$/.test(id) ||
      !title ||
      !artist ||
      !genre ||
      typeof year !== "number" ||
      !Number.isInteger(year) ||
      year < 1900 ||
      year > 2100
    )
      return null;
    return { type: b.type, id, title, artist, year, genre };
  }
  if (b.type === "removeSong" || b.type === "removeGenre")
    return id ? { type: b.type, id } : null;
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

/** Makes the change. False when the database's rules forbid it. */
export async function changeLibrary(
  sql: Sql,
  action: LibraryAction,
): Promise<boolean> {
  try {
    if (action.type === "addSong")
      await sql`
        INSERT INTO bingo.song (id, title, artist, year, genre)
        VALUES (${action.id}, ${action.title}, ${action.artist},
          ${action.year}, ${action.genre})`;
    else if (action.type === "editSong")
      await sql`
        UPDATE bingo.song
        SET title = ${action.title}, artist = ${action.artist},
          year = ${action.year}, genre = ${action.genre}
        WHERE id = ${action.id}`;
    else if (action.type === "removeSong")
      await sql`DELETE FROM bingo.song WHERE id = ${action.id}`;
    else if (action.type === "addGenre")
      await sql`
        INSERT INTO bingo.genre (id, name)
        VALUES (${slug(action.name)}, ${action.name})`;
    else if (action.type === "renameGenre")
      await sql`
        UPDATE bingo.genre SET name = ${action.name} WHERE id = ${action.id}`;
    else await sql`DELETE FROM bingo.genre WHERE id = ${action.id}`;
    return true;
  } catch (err) {
    // A name or song that is there already, or a list that is not.
    const code = (err as { code?: string }).code;
    if (code === "23505" || code === "23503") return false;
    throw err;
  }
}
