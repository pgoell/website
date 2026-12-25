import { describe, expect, it } from "vitest";
import { byArtist, statsOf } from "../review";

const song = (artist: string, title: string, year: number) => ({
  artist,
  title,
  year,
});
const songs = [
  song("The Cure", "Lovesong", 1989),
  song("ABBA", "Waterloo", 1974),
  song("Die Ärzte", "Westerland", 1988),
  song("ABBA", "Dancing Queen", 1976),
  song("Cher", "Believe", 1998),
];

describe("looking through a list", () => {
  it("sorts by artist without the article, then by title", () => {
    expect(byArtist(songs).map((s) => s.title)).toEqual([
      "Dancing Queen",
      "Waterloo",
      "Westerland",
      "Believe",
      "Lovesong",
    ]);
  });

  it("counts artists, decades and who is on it most", () => {
    expect(statsOf(songs)).toEqual({
      songs: 5,
      artists: 4,
      decades: [
        { decade: 1970, songs: 2 },
        { decade: 1980, songs: 2 },
        { decade: 1990, songs: 1 },
      ],
      most: [{ artist: "ABBA", songs: 2 }],
    });
    expect(
      statsOf([song("A", "x", 1961), song("B", "y", 1985)]).decades,
    ).toEqual([
      { decade: 1960, songs: 1 },
      { decade: 1970, songs: 0 },
      { decade: 1980, songs: 1 },
    ]);
    expect(statsOf([]).decades).toEqual([]);
  });
});
