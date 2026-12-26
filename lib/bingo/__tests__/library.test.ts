import postgres, { type Sql } from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  changeLibrary,
  parseLibraryAction,
  parseSuggestion,
  readLibrary,
  suggest,
} from "../library";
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

  it("reads a suggestion, and an admin's verdict on one", () => {
    const ask = { ...song, genre: "pop", by: " Anna " };
    expect(parseSuggestion(ask)).toEqual({ ...ask, by: "Anna" });
    expect(parseSuggestion({ ...ask, by: "" })).toBeNull();
    expect(parseSuggestion({ ...ask, id: "a b" })).toBeNull();
    expect(
      parseLibraryAction({
        type: "acceptSuggestion",
        n: 3,
        ...song,
        genres: ["pop", "rock"],
      }),
    ).toEqual({
      type: "acceptSuggestion",
      n: 3,
      genres: ["pop", "rock"],
      title: "T",
      artist: "A",
      year: 1999,
    });
    expect(parseLibraryAction({ type: "rejectSuggestion", n: 3 })).toEqual({
      type: "rejectSuggestion",
      n: 3,
    });
    expect(parseLibraryAction({ type: "rejectSuggestion" })).toBeNull();
    expect(
      parseLibraryAction({ type: "acceptSuggestions", ns: [1, 2] }),
    ).toEqual({ type: "acceptSuggestions", ns: [1, 2] });
    expect(
      parseLibraryAction({ type: "acceptSuggestions", ns: ["1"] }),
    ).toBeNull();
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
    const library = await readLibrary(sql, true);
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
      title: "Aber bitte mit Sahne",
      artist: "Udo Jürgens",
      year: 1974,
    };
    const find = async () =>
      (await readLibrary(sql, true)).songs.find((s) => s.id === "newtrack1");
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
      (await readLibrary(sql, true)).songs.find((s) => s.id === "x"),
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
    expect((await readLibrary(sql, true)).genres.at(-1)).toEqual({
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
    expect((await readLibrary(sql, true)).songs).toHaveLength(seedCount);
  });

  it("keeps suggestions for the admins, who accept or reject them", async () => {
    const ask = {
      id: "newtrack2",
      title: "Herz",
      artist: "Helene",
      year: 2014,
      genre: "pop",
      by: "Anna",
    };
    const listed = (await readLibrary(sql, true)).songs.find((s) =>
      s.genres.includes("pop"),
    );
    expect(await suggest(sql, ask)).toBe(true);
    expect(await suggest(sql, ask)).toBe(false);
    expect(await suggest(sql, { ...ask, genre: "nope" })).toBe(false);
    expect(await suggest(sql, { ...ask, id: listed?.id as string })).toBe(
      false,
    );
    expect(await suggest(sql, { ...ask, genre: "rock" })).toBe(true);

    expect((await readLibrary(sql, false)).suggestions).toEqual([]);
    expect((await readLibrary(sql, false)).admin).toBe(false);
    const [first, second] = (await readLibrary(sql, true)).suggestions;
    expect(first).toMatchObject({
      id: "newtrack2",
      genres: ["pop"],
      by: "Anna",
    });

    await changeLibrary(sql, {
      type: "acceptSuggestion",
      n: first?.n as number,
      genres: ["deutsch"],
      title: "Herzbeben",
      artist: "Helene Fischer",
      year: 2013,
    });
    await changeLibrary(sql, {
      type: "rejectSuggestion",
      n: second?.n as number,
    });
    const after = await readLibrary(sql, true);
    expect(after.suggestions).toEqual([]);
    expect(after.songs.find((s) => s.id === "newtrack2")).toEqual({
      asked: 0,
      got: 0,
      id: "newtrack2",
      title: "Herzbeben",
      artist: "Helene Fischer",
      year: 2013,
      genres: ["deutsch"],
    });
  });

  it("takes each song once and only the original from visitors", async () => {
    const ask = {
      id: "other1",
      title: "Take On Me - 2015 Remaster",
      artist: "a-ha",
      year: 1985,
      genre: "rock",
      by: "Anna",
    };
    expect(await suggest(sql, ask)).toBe(false);
    expect(await changeLibrary(sql, { type: "addSong", ...ask })).toBe(false);
    const fresh = { ...ask, title: "The Sun Always Shines on T.V." };
    expect(await suggest(sql, { ...fresh, title: "Manhattan - Live" })).toBe(
      false,
    );
    expect(await suggest(sql, fresh)).toBe(true);
    expect(await suggest(sql, { ...fresh, id: "other2" })).toBe(false);
  });

  it("remembers a rejected song, on every list, until it is put back", async () => {
    const ask = {
      id: "no1",
      title: "Obscure",
      artist: "Nobody",
      year: 2001,
      genre: "pop",
      by: "Anna",
    };
    await suggest(sql, ask);
    const n = (await readLibrary(sql, true)).suggestions[0]?.n as number;
    const { genre, ...rest } = ask;
    const waiting = { ...rest, n, genres: [genre] };
    await changeLibrary(sql, { type: "rejectSuggestion", n });
    const after = await readLibrary(sql, true);
    expect(after.suggestions).toEqual([]);
    expect(after.rejected).toEqual([waiting]);
    expect((await readLibrary(sql, false)).rejected).toEqual([]);
    expect(await suggest(sql, { ...ask, genre: "rock" })).toBe(false);
    expect(await suggest(sql, { ...ask, id: "no2" })).toBe(false);

    await changeLibrary(sql, { type: "restoreSuggestion", n });
    expect((await readLibrary(sql, true)).suggestions).toEqual([waiting]);
    await changeLibrary(sql, { type: "rejectSuggestion", n });
    await changeLibrary(sql, { type: "addSong", ...ask });
    expect((await readLibrary(sql, true)).rejected).toEqual([]);
  });

  it("accepts many at once, each on its lists, but no song twice", async () => {
    await sql`
      INSERT INTO bingo.suggestion
        (song_id, title, artist, year, genre_id, genres, by, ours)
      VALUES
        ('m1', 'One', 'A', 1990, 'pop', '{pop,rock,gone}', 'Us', true),
        ('m2', 'Two', 'B', 1991, 'rock', '{rock}', 'Us', true),
        ('m3', 'Two', 'B', 1991, 'pop', '{pop}', 'Us', true),
        ('m4', 'Take On Me', 'a-ha', 1985, 'rock', '{rock}', 'Us', true),
        ('m5', 'Five', 'C', 1992, 'pop', '{gone}', 'Us', true)`;
    const ns = (await readLibrary(sql, true)).suggestions.map((s) => s.n);
    expect(await changeLibrary(sql, { type: "acceptSuggestions", ns })).toBe(
      true,
    );
    const after = await readLibrary(sql, true);
    const lists = (id: string) =>
      after.songs.find((s) => s.id === id)?.genres.sort();
    expect(lists("m1")).toEqual(["pop", "rock"]);
    expect(lists("m2")).toEqual(["rock"]);
    expect(after.suggestions.map((s) => s.id)).toEqual(["m3", "m4", "m5"]);
  });
});
