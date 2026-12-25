import postgres, { type Sql } from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { changeLibrary, parseLibraryAction, readLibrary } from "../library";
import { migrate } from "../schema";
import list from "../songs.json";

describe("parseLibraryAction", () => {
  const song = {
    id: "abc123",
    title: "T",
    artist: "A",
    year: 1999,
    genre: "pop",
  };

  it("reads the changes and trims their words", () => {
    expect(
      parseLibraryAction({ type: "addSong", ...song, title: " T " }),
    ).toEqual({ type: "addSong", ...song });
    expect(
      parseLibraryAction({ type: "addGenre", name: " Schlager " }),
    ).toEqual({
      type: "addGenre",
      name: "Schlager",
    });
    expect(parseLibraryAction({ type: "removeSong", id: "abc123" })).toEqual({
      type: "removeSong",
      id: "abc123",
    });
  });

  it("refuses anything else", () => {
    for (const body of [
      null,
      { type: "addSong", ...song, year: "1999" },
      { type: "addSong", ...song, year: 1850 },
      { type: "addSong", ...song, id: "a b" },
      { type: "editSong", ...song, title: "" },
      { type: "addGenre", name: "x".repeat(31) },
      { type: "renameGenre", id: "pop" },
      { type: "dropEverything" },
    ])
      expect(parseLibraryAction(body)).toBeNull();
  });
});

const url = process.env.TEST_DATABASE_URL;
const OWN = "bingo_library_test";

describe.skipIf(!url)("the song lists in Postgres", () => {
  let sql: Sql;

  beforeAll(async () => {
    const admin = postgres(url ?? "", { max: 1, onnotice: () => {} });
    const [found] =
      await admin`SELECT 1 FROM pg_database WHERE datname = ${OWN}`;
    if (!found) await admin.unsafe(`CREATE DATABASE ${OWN}`);
    await admin.end();
    const own = new URL(url ?? "");
    own.pathname = `/${OWN}`;
    sql = postgres(own.toString(), { max: 3, onnotice: () => {} });
  });
  beforeEach(async () => {
    await sql`DROP SCHEMA IF EXISTS bingo CASCADE`;
    await migrate(sql);
  });
  afterAll(() => sql.end());

  it("starts as the song file", async () => {
    const library = await readLibrary(sql);
    expect(library.genres).toHaveLength(8);
    expect(library.songs).toHaveLength(list.length);
  });

  it("adds, corrects, moves and removes songs and lists", async () => {
    expect(
      await changeLibrary(sql, { type: "addGenre", name: "Schlager & Co" }),
    ).toBe(true);
    expect(
      await changeLibrary(sql, { type: "addGenre", name: "Schlager & Co" }),
    ).toBe(false);
    const song = {
      id: "newtrack1",
      title: "Griechischer Wein",
      artist: "Udo Jürgens",
      year: 1974,
      genre: "schlager-co",
    };
    expect(await changeLibrary(sql, { type: "addSong", ...song })).toBe(true);
    expect(await changeLibrary(sql, { type: "addSong", ...song })).toBe(false);
    expect(
      await changeLibrary(sql, {
        type: "addSong",
        ...song,
        id: "x",
        genre: "nope",
      }),
    ).toBe(false);

    await changeLibrary(sql, { type: "editSong", ...song, year: 1975 });
    await changeLibrary(sql, {
      type: "renameGenre",
      id: "schlager-co",
      name: "Schlager",
    });
    let library = await readLibrary(sql);
    expect(library.genres.at(-1)).toEqual({
      id: "schlager-co",
      name: "Schlager",
    });
    expect(library.songs.find((s) => s.id === "newtrack1")?.year).toBe(1975);

    await changeLibrary(sql, { type: "removeGenre", id: "schlager-co" });
    library = await readLibrary(sql);
    expect(library.genres).toHaveLength(8);
    expect(library.songs.find((s) => s.id === "newtrack1")).toBeUndefined();

    const first = library.songs[0]?.id as string;
    await changeLibrary(sql, { type: "removeSong", id: first });
    expect((await readLibrary(sql)).songs).toHaveLength(list.length - 1);
  });
});
