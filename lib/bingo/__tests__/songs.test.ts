import { describe, expect, it } from "vitest";
import list from "../songs.json";

describe("the song file the lists start from", () => {
  it("has songs for eight lists, each once, with a sane year", () => {
    const genres = new Set(list.map((s) => s.genre));
    expect(genres.size).toBe(8);
    for (const genre of genres)
      expect(list.filter((s) => s.genre === genre).length).toBeGreaterThan(20);
    expect(new Set(list.map((s) => s.id)).size).toBe(list.length);
    for (const song of list) {
      expect(song.year).toBeGreaterThan(1949);
      expect(song.year).toBeLessThan(2030);
    }
  });
});
