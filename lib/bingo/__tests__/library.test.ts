import postgres, { type Sql } from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { changeLibrary, parseLibraryAction, readLibrary } from "../library";
import { migrate } from "../schema";
import seed from "../songs.json";

const seedCount = seed.length;

describe("parseLibraryAction", () => {
  const song = { id: "abc123", title: "T", artist: "A", year: 1999 };

  it("reads the changes and trims their words", () => {
    expect(
      parseLibraryAction({
        type: "addSong",
        ...song,
        title: " T ",
        genre: "pop",
      }),
    ).toEqual({ type: "addSong", ...song, genre: "pop" });
    expect(
      parseLibraryAction({ type: "editSong", ...song, genre: "x" }),
    ).toEqual({
      type: "editSong",
      ...song,
    });
    expect(
      parseLibraryAction({
        type: "listSong",
        id: "abc123",
        genre: "pop",
        on: false,
      }),
    ).toEqual({ type: "listSong", id: "abc123", genre: "pop", on: false });
    expect(
      parseLibraryAction({ type: "addGenre", name: " Schlager " }),
    ).toEqual({
      type: "addGenre",
      name: "Schlager",
    });
  });

  it("refuses anything else", () => {
    for (const body of [
      null,
      { type: "addSong", ...song },
      { type: "addSong", ...song, genre: "pop", year: "1999" },
      { type: "addSong", ...song, genre: "pop", year: 1850 },
      { type: "addSong", ...song, genre: "pop", id: "a b" },
      { type: "editSong", ...song, title: "" },
      { type: "listSong", id: "abc123", genre: "pop" },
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
    expect(library.songs).toHaveLength(seedCount);
    expect(library.songs.every((s) => s.genres.length === 1)).toBe(true);
  });

  it("keeps a song on several lists, and until its last list goes", async () => {
    const add = (name: string) =>
      changeLibrary(sql, { type: "addGenre", name });
    expect(await add("Schlager & Co")).toBe(true);
    expect(await add("Schlager & Co")).toBe(false);
    const song = {
      id: "newtrack1",
      title: "Griechischer Wein",
      artist: "Udo Jürgens",
      year: 1974,
    };
    const find = async () =>
      (await readLibrary(sql)).songs.find((s) => s.id === "newtrack1");
    const list = (genre: string, on: boolean) =>
      changeLibrary(sql, { type: "listSong", id: "newtrack1", genre, on });

    expect(
      await changeLibrary(sql, {
        type: "addSong",
        ...song,
        genre: "schlager-co",
      }),
    ).toBe(true);
    expect(
      await changeLibrary(sql, {
        type: "addSong",
        ...song,
        id: "x",
        genre: "nope",
      }),
    ).toBe(false);
    expect(
      (await readLibrary(sql)).songs.find((s) => s.id === "x"),
    ).toBeUndefined();

    // On a second list it is one song still, with one year.
    await changeLibrary(sql, {
      type: "addSong",
      ...song,
      year: 2001,
      genre: "deutsch",
    });
    await list("oldies", true);
    expect((await find())?.genres.sort()).toEqual([
      "deutsch",
      "oldies",
      "schlager-co",
    ]);
    expect((await find())?.year).toBe(1974);
    await changeLibrary(sql, { type: "editSong", ...song, year: 1975 });
    expect((await find())?.year).toBe(1975);

    await changeLibrary(sql, {
      type: "renameGenre",
      id: "schlager-co",
      name: "Schlager",
    });
    expect((await readLibrary(sql)).genres.at(-1)).toEqual({
      id: "schlager-co",
      name: "Schlager",
    });

    // A list goes: the song stays where else it is, and goes with its last.
    await changeLibrary(sql, { type: "removeGenre", id: "schlager-co" });
    expect((await find())?.genres.sort()).toEqual(["deutsch", "oldies"]);
    await list("oldies", false);
    expect((await find())?.genres).toEqual(["deutsch"]);
    await list("deutsch", false);
    expect(await find()).toBeUndefined();
    expect((await readLibrary(sql)).songs).toHaveLength(seedCount);
  });
});
