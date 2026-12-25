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

  it("takes a title with, without or by its words in brackets", () => {
    const of = (title: string) => ({ ...song, title });
    const feel = of("I Got You (I Feel Good)");
    expect(isRight("green", "I feel good", feel)).toBe(true);
    expect(isRight("green", "I got you", feel)).toBe(true);
    expect(isRight("green", "I got you I feel good", feel)).toBe(true);
    expect(
      isRight(
        "green",
        "I can't get no satisfaction",
        of("(I Can't Get No) Satisfaction"),
      ),
    ).toBe(true);
    expect(
      isRight("green", "Satisfaction", of("(I Can't Get No) Satisfaction")),
    ).toBe(true);
    expect(
      isRight(
        "green",
        "thats the way i like it",
        of("That's the Way (I Like It)"),
      ),
    ).toBe(true);
  });

  it("takes an act without its article and one name of several", () => {
    const by = (artist: string) => ({ ...song, artist });
    expect(isRight("yellow", "Toten Hosen", by("Die Toten Hosen"))).toBe(true);
    expect(isRight("yellow", "ärzte", by("Die Ärzte"))).toBe(true);
    expect(isRight("yellow", "Macklemore", by("Macklemore & Ryan Lewis"))).toBe(
      true,
    );
    expect(
      isRight("yellow", "Simon and Garfunkel", by("Simon & Garfunkel")),
    ).toBe(true);
    expect(
      isRight("yellow", "Earth Wind and Fire", by("Earth, Wind & Fire")),
    ).toBe(true);
    expect(isRight("yellow", "Queen", by("Die Toten Hosen"))).toBe(false);
  });
});
