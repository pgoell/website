import { describe, expect, it } from "vitest";
import { isRight, yearOf } from "../answer";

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

  it("takes one name of a feature, and a last name alone", () => {
    const by = (artist: string) => ({ ...song, artist });
    const right = (guess: string, artist: string) =>
      isRight("yellow", guess, by(artist));
    for (const guess of ["Rihanna", "Jay-Z", "Rihanna feat. Jay-Z"])
      expect(right(guess, "Rihanna feat. Jay-Z")).toBe(true);
    expect(right("Drake", "Rihanna (ft. Drake)")).toBe(true);
    expect(right("Loud Luxury", "Loud Luxury x Brando")).toBe(true);
    expect(right("Jackson", "Michael Jackson")).toBe(true);
    expect(right("Michael", "Michael Jackson")).toBe(false);
    expect(right("Boys", "Backstreet Boys")).toBe(false);
    expect(right("Lil Nas X", "Lil Nas X")).toBe(true);
    // The words between names are words of their own.
    expect(right("Ferdinand", "Franz Ferdinand")).toBe(true);
    expect(right("Andreas", "Andreas Bourani")).toBe(false);
  });
});

describe("yearOf", () => {
  it("reads two digits as the latest year that has come", () => {
    expect(yearOf("26", 2026)).toBe(2026);
    expect(yearOf("27", 2026)).toBe(1927);
    expect(yearOf("49", 2026)).toBe(1949);
    expect(yearOf("80s", 2026)).toBe(1980);
    expect(yearOf("1949", 2026)).toBe(1949);
    expect(yearOf("nope", 2026)).toBeNull();
  });
});
