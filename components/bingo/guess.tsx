"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { ANSWER_MAX, CATEGORY, type Color } from "@/lib/bingo/types";
import s from "./bingo.module.css";

/** How long before the end an unsent guess goes in, so it arrives in time. */
const HAND_IN_MS = 700;

const DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];

/**
 * Where a player types the guess for the song that plays. A decade is one
 * tap; a year or a name is typed. It can be changed until the reveal.
 */
export function Guess({
  color,
  mine,
  endsIn,
  onAnswer,
}: {
  color: Color;
  /** The guess already sent. */
  mine: string | null;
  /** Milliseconds left, while a countdown runs. */
  endsIn: number | null;
  onAnswer: (text: string) => void;
}) {
  const t = useTranslations("games.bingo.room");
  const [text, setText] = useState(mine ?? "");
  const category = CATEGORY[color];
  const year = category === "year" || category === "yearRange";

  // Time is up: what stands in the field goes in, sent or not.
  const last = useRef(() => {});
  last.current = () => {
    if (text.trim() && text.trim() !== mine) onAnswer(text);
  };
  useEffect(() => {
    if (endsIn === null) return;
    const timer = setTimeout(
      () => last.current(),
      Math.max(0, endsIn - HAND_IN_MS),
    );
    return () => clearTimeout(timer);
  }, [endsIn]);

  if (category === "decade")
    return (
      <div className={s.chips}>
        {DECADES.map((decade) => (
          <button
            key={decade}
            type="button"
            className={s.chip}
            data-on={mine === `${decade}s` || undefined}
            onClick={() => onAnswer(`${decade}s`)}
          >
            {String(decade).slice(2)}s
          </button>
        ))}
      </div>
    );

  return (
    <form
      className={s.guess}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (text.trim()) onAnswer(text);
      }}
    >
      <input
        className={s.input}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t(year ? "guessYear" : "guessText")}
        inputMode={year ? "numeric" : "text"}
        maxLength={year ? 4 : ANSWER_MAX}
        autoComplete="off"
        aria-label={t("guess")}
      />
      <button
        type="submit"
        className={s.btnQuiet}
        disabled={!text.trim() || text.trim() === mine}
      >
        {mine ? t("change") : t("lockIn")}
      </button>
    </form>
  );
}

/** The seconds left until the song shows. */
export function Countdown({ ms }: { ms: number }) {
  const [left, setLeft] = useState(ms);
  useEffect(() => {
    const end = performance.now() + ms;
    setLeft(ms);
    const timer = setInterval(
      () => setLeft(Math.max(0, end - performance.now())),
      100,
    );
    return () => clearInterval(timer);
  }, [ms]);
  return <p className={s.countdown}>{Math.ceil(left / 1000)}</p>;
}
