import { describe, expect, it } from "vitest";
import {
  cleanName,
  dealCard,
  hasBingo,
  needs,
  parseAction,
  roomCode,
  sidesOf,
  teamsOf,
  toBingo,
} from "../card";
import { type Card, CODE_ALPHABET, COLORS, NAME_MAX, RULES } from "../types";

const none = () => Array(25).fill(false);
const marked = (cells: number[]) => none().map((_, i) => cells.includes(i));

describe("dealCard", () => {
  it("has five squares of each colour", () => {
    const card = dealCard();
    expect(card).toHaveLength(25);
    for (const c of COLORS) expect(card.filter((x) => x === c)).toHaveLength(5);
  });

  it("spreads the colours over a small card as evenly as they go", () => {
    for (const size of [3, 4] as const) {
      const card = dealCard(size);
      expect(card).toHaveLength(size * size);
      const counts = COLORS.map((c) => card.filter((x) => x === c).length);
      expect(Math.max(...counts) - Math.min(...counts)).toBe(1);
    }
  });

  it("shuffles with the random source", () => {
    expect(dealCard(5, () => 0.999)).toEqual(
      Array.from({ length: 5 }, () => COLORS).flat(),
    );
    expect(dealCard(5, () => 0)).not.toEqual(dealCard(5, () => 0.999));
  });
});

describe("roomCode", () => {
  it("takes four letters from the alphabet", () => {
    expect(roomCode(() => 0)).toBe("AAAA");
    expect(roomCode(() => 0.999)).toBe("ZZZZ");
    expect(roomCode()).toMatch(new RegExp(`^[${CODE_ALPHABET}]{4}$`));
  });
});

describe("hasBingo", () => {
  it("finds rows, columns and both diagonals", () => {
    expect(hasBingo(marked([5, 6, 7, 8, 9]))).toBe(true);
    expect(hasBingo(marked([2, 7, 12, 17, 22]))).toBe(true);
    expect(hasBingo(marked([0, 6, 12, 18, 24]))).toBe(true);
    expect(hasBingo(marked([4, 8, 12, 16, 20]))).toBe(true);
  });

  it("needs the whole line", () => {
    expect(hasBingo(none())).toBe(false);
    expect(hasBingo(marked([0, 1, 2, 3, 5]))).toBe(false);
    expect(hasBingo(marked([4, 5, 6, 7, 8]))).toBe(false);
  });
});

describe("needs", () => {
  const card: Card = COLORS.flatMap((c) => Array(5).fill(c));
  it("names the colours one square short of a line", () => {
    expect(needs(card, marked([0, 1, 2, 3]))).toEqual(["blue"]);
    // The top row waits for a blue, the first column for a purple.
    expect(needs(card, marked([0, 1, 2, 3, 5, 10, 15]))).toEqual([
      "blue",
      "purple",
    ]);
  });
  it("is silent before and after", () => {
    expect(needs(card, marked([0, 1, 2]))).toEqual([]);
    expect(needs(card, marked([0, 1, 2, 3, 4, 5, 6, 7, 8]))).toEqual([]);
  });
});

describe("cleanName", () => {
  it("trims and keeps 1 to NAME_MAX characters", () => {
    expect(cleanName("  Alicia ")).toBe("Alicia");
    expect(cleanName("x".repeat(NAME_MAX))).toBe("x".repeat(NAME_MAX));
    expect(cleanName("x".repeat(NAME_MAX + 1))).toBeNull();
    expect(cleanName("   ")).toBeNull();
    expect(cleanName(3)).toBeNull();
  });
});

describe("patterns", () => {
  const on = (size: number, cells: number[]) =>
    Array.from({ length: size * size }, (_, i) => cells.includes(i));
  it("asks for the corners, both diagonals or everything", () => {
    expect(hasBingo(on(4, [0, 3, 12, 15]), "corners")).toBe(true);
    expect(hasBingo(on(4, [0, 1, 2, 3]), "corners")).toBe(false);
    expect(hasBingo(on(3, [0, 2, 4, 6, 8]), "cross")).toBe(true);
    expect(toBingo(on(3, [0, 2, 6, 8]), "cross")).toBe(1);
    expect(toBingo(on(3, [0]), "full")).toBe(8);
    expect(hasBingo(on(3, [0, 1, 2]))).toBe(true);
  });
});

describe("teamsOf and sidesOf", () => {
  it("fills the smallest team with those who chose none", () => {
    expect(teamsOf([null, 1, 1, null, null], 2)).toEqual([0, 1, 1, 0, 0]);
    expect(teamsOf([4, null], 2)).toEqual([0, 1]);
    expect(teamsOf([1, null], 0)).toEqual([null, null]);
  });
  it("puts the seats of a team together", () => {
    expect(sidesOf([{ team: 1 }, { team: 0 }, { team: 1 }])).toEqual([
      { team: 1, seats: [0, 2] },
      { team: 0, seats: [1] },
    ]);
    expect(sidesOf([{ team: null }, { team: null }])).toHaveLength(2);
  });
});

describe("parseAction for rules, the song and the joker", () => {
  it("reads them and refuses what is not one", () => {
    const rules = { ...RULES, clip: 5, start: "random" };
    expect(parseAction({ type: "rules", rules: { ...rules, x: 1 } })).toEqual({
      type: "rules",
      rules,
    });
    expect(parseAction({ type: "rules", rules: { clip: 5 } })).toBeNull();
    expect(
      parseAction({ type: "rules", rules: { ...RULES, clip: 3 } }),
    ).toBeNull();
    expect(
      parseAction({ type: "rules", rules: { ...RULES, size: 6 } }),
    ).toBeNull();
    expect(parseAction({ type: "react", player: "p", emoji: "x" })).toBeNull();
    expect(parseAction({ type: "team", player: "p", team: 1 })).toEqual({
      type: "team",
      player: "p",
      team: 1,
    });
    expect(parseAction({ type: "play", device: "d" })).toEqual({
      type: "play",
      device: "d",
    });
    expect(parseAction({ type: "play" })).toBeNull();
    expect(parseAction({ type: "joker", player: "p", color: "blue" })).toEqual({
      type: "joker",
      player: "p",
      color: "blue",
    });
    expect(
      parseAction({ type: "joker", player: "p", color: "red" }),
    ).toBeNull();
  });
});

describe("parseAction", () => {
  it("reads the three actions", () => {
    expect(parseAction({ type: "start" })).toEqual({ type: "start" });
    expect(parseAction({ type: "spin", x: 1 })).toEqual({
      type: "spin",
      music: false,
    });
    expect(parseAction({ type: "mark", player: "p", cell: 24 })).toEqual({
      type: "mark",
      player: "p",
      cell: 24,
    });
  });

  it("reads a spin with a player, a reveal and the genres", () => {
    expect(parseAction({ type: "spin", music: true })).toEqual({
      type: "spin",
      music: true,
    });
    expect(parseAction({ type: "reveal" })).toEqual({ type: "reveal" });
    expect(parseAction({ type: "genres", genres: ["pop", "pop"] })).toEqual({
      type: "genres",
      genres: ["pop"],
    });
  });

  it("reads decades and drops lists that choose none", () => {
    expect(
      parseAction({
        type: "decades",
        decades: { all: [1980], lists: { pop: [1990, 2000], rock: [] } },
      }),
    ).toEqual({
      type: "decades",
      decades: { all: [1980], lists: { pop: [1990, 2000] } },
    });
  });

  it("refuses anything else", () => {
    for (const body of [
      { type: "genres", genres: [] },
      { type: "decades", decades: { all: [1985], lists: {} } },
      { type: "decades", decades: { all: [], lists: { pop: ["80s"] } } },
      { type: "decades", decades: { all: [] } },
      { type: "genres", genres: [1] },
      null,
      "start",
      { type: "end" },
      { type: "mark", cell: 1 },
      { type: "mark", player: "p", cell: 25 },
      { type: "mark", player: "p", cell: 1.5 },
    ])
      expect(parseAction(body)).toBeNull();
  });
});
