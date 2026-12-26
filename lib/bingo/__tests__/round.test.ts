import { describe, expect, it } from "vitest";
import { summarize } from "../summary";
import { timeline } from "../timeline";
import type { Heard } from "../types";

describe("summarize", () => {
  const spin = (title: string, right: number[], ms?: number): Heard => ({
    color: "pink",
    song: { title, artist: "x", year: 1980 },
    right,
    all: right.length === 3,
    fastest: ms ? { seat: right[0] as number, ms } : null,
  });

  it("finds the best of the round and the songs that stand out", () => {
    const heard = [
      spin("d", [0, 1, 2], 4000),
      spin("c", []),
      spin("b", [1], 2500),
      spin("a", [1, 0], 9000),
    ];
    const round = summarize(heard, 3);
    expect(round.most).toEqual({ seats: [1], count: 3 });
    expect(round.streak).toEqual({ seats: [1], count: 2 });
    expect(round.fastest).toMatchObject({ seat: 1, ms: 2500 });
    expect(round.nobody.map((s) => s.title)).toEqual(["c"]);
    expect(round.everybody.map((s) => s.title)).toEqual(["d"]);
  });

  it("has nothing to say about a round without songs", () => {
    expect(summarize([], 2)).toEqual({
      most: null,
      streak: null,
      fastest: null,
      nobody: [],
      everybody: [],
    });
  });
});

describe("timeline", () => {
  const said = (name: string, answer: string | null) => ({
    name,
    answer,
    joker: null,
    right: null,
  });

  it("puts those who said the same year on one point", () => {
    const line = timeline(
      [said("Ana", "1984"), said("Ben", "1984"), said("Cem", null)],
      "pink",
      null,
    );
    expect(line?.points).toMatchObject([
      { year: 1984, names: ["Ana", "Ben"], at: 50, row: 0 },
    ]);
    expect(line?.at).toBeNull();
  });

  it("spans the guesses and the answer, and stacks names that would touch", () => {
    const line = timeline(
      [
        said("Alexandra", "1980"),
        said("Benedikt", "1981"),
        said("Cem", "2000"),
      ],
      "blue",
      1970,
    );
    expect(line?.at).toBe(6);
    expect(line?.points.map((p) => p.row)).toEqual([0, 1, 0]);
    expect(line?.points[2]?.at).toBe(94);
    for (const p of line?.points ?? []) {
      expect(p.label).toBeGreaterThan(0);
      expect(p.label).toBeLessThan(100);
    }
  });

  it("is only for years", () => {
    expect(timeline([said("Ana", "1984")], "yellow", 1984)).toBeNull();
    expect(timeline([said("Ana", "80s")], "purple", 1984)).toBeNull();
    expect(
      timeline([{ ...said("Ana", "1984"), joker: "pink" }], "green", null),
    ).not.toBeNull();
  });
});
