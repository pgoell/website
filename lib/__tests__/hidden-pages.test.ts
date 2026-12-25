import { describe, expect, it } from "vitest";
import { isClosedPage, isHiddenPage } from "../hidden-pages";

describe("isHiddenPage", () => {
  it("hides the sections and every page below them", () => {
    for (const p of ["/games", "/games/wordle/solver", "/tools/pomodoro"])
      expect(isHiddenPage(p)).toBe(true);
  });
  it("keeps the rest of the site", () => {
    for (const p of [
      "/",
      "/impressum",
      "/datenschutz",
      "/blog",
      "/blog/hello",
      "/gamesroom",
    ])
      expect(isHiddenPage(p)).toBe(false);
  });
  it("opens an unlisted page by link while its section stays closed", () => {
    expect(isHiddenPage("/games/bingo")).toBe(true);
    expect(isClosedPage("/games/bingo")).toBe(false);
    expect(isClosedPage("/games/bingo/ABCD")).toBe(false);
    expect(isClosedPage("/games")).toBe(true);
    expect(isClosedPage("/games/wordle")).toBe(true);
    expect(isClosedPage("/blog")).toBe(false);
  });
});
