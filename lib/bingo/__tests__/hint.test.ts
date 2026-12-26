import { describe, expect, it } from "vitest";
import { hintFor } from "../hint";
import type { Color } from "../types";

const song = {
  title: "I Got You (I Feel Good)",
  artist: "James Brown",
  year: 1965,
};
const hint = (color: Color, step: number, n = 1, year = song.year) =>
  hintFor(color, { ...song, year }, step, n, 2026);

describe("hintFor", () => {
  it("shows the shape of a name, then more letters", () => {
    expect(hint("yellow", 1)).toEqual({ letters: "J•••• •••••" });
    expect(hint("yellow", 2)).toEqual({ letters: "J•••• B••••" });
    expect(hint("green", 1)).toEqual({ letters: "I ••• •••" });
    const queen = { ...song, artist: "Queen" };
    expect(hintFor("yellow", queen, 1, 1)).toEqual({ letters: "Q••••" });
    expect(hintFor("yellow", queen, 2, 1)).toEqual({ letters: "Qu•••" });
  });

  it("narrows an exact year down to a decade, then half of it", () => {
    expect(hint("pink", 1)).toEqual({ from: 1960, to: 1969 });
    expect(hint("pink", 2)).toEqual({ from: 1965, to: 1969 });
  });

  it("gives two decades where one would be the answer", () => {
    expect(hint("purple", 1, 1)).toEqual({ from: 1960, to: 1979 });
    expect(hint("purple", 2, 2)).toEqual({ from: 1950, to: 1969 });
    expect(hint("blue", 1, 1)).toEqual({ from: 1960, to: 1979 });
    expect(hint("blue", 2, 1)).toEqual({ from: 1960, to: 1969 });
    // Not into the forties, nor into the future.
    expect(hint("purple", 1, 2, 1955)).toEqual({ from: 1950, to: 1969 });
    expect(hint("purple", 1, 1, 2021)).toEqual({ from: 2010, to: 2029 });
  });
});
