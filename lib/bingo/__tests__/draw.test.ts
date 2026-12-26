import { describe, expect, it } from "vitest";
import { type Candidate, drawSong, easeOf } from "../draw";

const song = (id: string, part: Partial<Candidate> = {}): Candidate => ({
  id,
  artist: id,
  year: 1985,
  played: false,
  last: null,
  results: [],
  ...part,
});
const got = (n: number) => [{ color: "blue" as const, asked: 10, got: n }];

describe("easeOf", () => {
  it("judges a song by the usual rate of its colour", () => {
    const ease = easeOf([
      song("known", { results: got(9) }),
      song("obscure", { results: got(1) }),
      // Two of ten is normal for an exact year when nobody does better.
      song("year", { results: [{ color: "pink", asked: 10, got: 2 }] }),
    ]);
    expect(ease.get("known")).toBeGreaterThan(ease.get("year") as number);
    expect(ease.get("year")).toBeGreaterThan(ease.get("obscure") as number);
  });

  it("guesses a new song by its artist", () => {
    const ease = easeOf([
      song("a1", { artist: "A", results: got(9) }),
      song("a2", { artist: "A" }),
      song("b1", { artist: "B", results: got(1) }),
      song("b2", { artist: "B" }),
    ]);
    expect(ease.get("a2")).toBeGreaterThan(ease.get("b2") as number);
  });
});

describe("drawSong", () => {
  const all = (songs: Candidate[], level: "mixed" | "easy" | "hard") =>
    new Set(
      Array.from({ length: 20 }, (_, i) =>
        drawSong(songs, level, () => i / 20),
      ),
    );

  it("takes new songs first, then the evening longest ago", () => {
    const songs = [
      song("tonight", { played: true, last: "2026-12-26" }),
      song("autumn", { last: "2026-10-01" }),
      song("summer", { last: "2026-07-01" }),
      song("new"),
    ];
    expect(all(songs, "mixed")).toEqual(new Set(["new"]));
    expect(all(songs.slice(0, 3), "mixed")).toEqual(new Set(["summer"]));
    expect(all(songs.slice(0, 1), "mixed")).toEqual(new Set(["tonight"]));
    expect(drawSong([], "easy")).toBeNull();
  });

  it("keeps to the easier or the harder half", () => {
    const songs = [9, 7, 3, 1].map((n) => song(`s${n}`, { results: got(n) }));
    expect(all(songs, "easy")).toEqual(new Set(["s9", "s7"]));
    expect(all(songs, "hard")).not.toContain("s9");
    expect(all(songs, "hard")).toContain("s1");
  });

  it("draws from all songs while nothing is known about them", () => {
    const songs = ["a", "b", "c", "d"].map((id) => song(id));
    expect(all(songs, "hard").size).toBe(4);
    expect(all(songs, "easy").size).toBe(4);
  });
});
