import { describe, expect, it } from "vitest";
import { drawSong, songOf } from "../songs";
import list from "../songs.json";
import { GENRES } from "../types";

describe("the song list", () => {
  it("has songs for every genre, each once, with a sane year", () => {
    for (const genre of GENRES)
      expect(list.filter((s) => s.genre === genre).length).toBeGreaterThan(20);
    expect(new Set(list.map((s) => s.id)).size).toBe(list.length);
    for (const song of list) {
      expect(GENRES).toContain(song.genre);
      expect(song.year).toBeGreaterThan(1949);
      expect(song.year).toBeLessThan(2030);
    }
  });
});

describe("drawSong", () => {
  const pop = list.filter((s) => s.genre === "pop").map((s) => s.id);

  it("draws from the genres, skipping what has played", () => {
    const last = pop.at(-1) as string;
    expect(drawSong(["pop"], pop.slice(0, -1))).toBe(last);
    expect(songOf(last)?.title).toBeTruthy();
  });

  it("starts over once everything has played", () => {
    expect(pop).toContain(drawSong(["pop"], pop));
  });
});
