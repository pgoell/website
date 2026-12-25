import { describe, expect, it } from "vitest";
import { isRight } from "../answer";

const song = {
  title: "I Wanna Dance with Somebody (Who Loves Me)",
  artist: "Whitney Houston",
  year: 1987,
};

describe("isRight", () => {
  it("takes the exact year only for pink", () => {
    expect(isRight("pink", "1987", song)).toBe(true);
    expect(isRight("pink", "87", song)).toBe(true);
    expect(isRight("pink", "1986", song)).toBe(false);
    expect(isRight("pink", "no idea", song)).toBe(false);
  });

  it("takes three years either way for blue", () => {
    expect(isRight("blue", "1984", song)).toBe(true);
    expect(isRight("blue", "1990", song)).toBe(true);
    expect(isRight("blue", "1991", song)).toBe(false);
  });

  it("takes any year of the decade for purple", () => {
    expect(isRight("purple", "1980s", song)).toBe(true);
    expect(isRight("purple", "80s", song)).toBe(true);
    expect(isRight("purple", "1990s", song)).toBe(false);
    expect(isRight("purple", "07", { ...song, year: 2003 })).toBe(true);
  });

  it("forgives case, accents, brackets, 'the' and a typo", () => {
    expect(isRight("yellow", "whitney housten", song)).toBe(true);
    expect(isRight("yellow", "Whitney", song)).toBe(false);
    expect(isRight("green", "i wanna dance with somebody", song)).toBe(true);
    expect(isRight("green", "I will always love you", song)).toBe(false);
    expect(
      isRight("yellow", "beatles", { ...song, artist: "The Beatles" }),
    ).toBe(true);
    expect(isRight("yellow", "Beyonce", { ...song, artist: "Beyoncé" })).toBe(
      true,
    );
    expect(isRight("yellow", "", song)).toBe(false);
  });
});
