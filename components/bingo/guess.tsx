"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { ANSWER_MAX, CATEGORY, type Color } from "@/lib/bingo/types";
import s from "./bingo.module.css";

/** How long before the end an unsent guess goes in, so it arrives in time. */
const HAND_IN_MS = 700;

const DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];

/** A year in two taps, without a keyboard over half the phone. */
function YearPad({
  mine,
  onAnswer,
}: {
  mine: string | null;
  onAnswer: (text: string) => void;
}) {
  const t = useTranslations("games.bingo.room");
  const given = mine ? Number(mine) : null;
  const [decade, setDecade] = useState(
    given ? Math.floor(given / 10) * 10 : null,
  );
  const now = new Date().getFullYear();
  return (
    <div className={s.pad}>
      <p className={s.label}>
        {t(decade === null ? "chooseDecade" : "chooseYear")}
      </p>
      <div className={s.padDecades}>
        {DECADES.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={d === decade}
            data-on={d === decade || undefined}
            onClick={() => setDecade(d)}
          >
            {String(d).slice(2)}s
          </button>
        ))}
      </div>
      {decade !== null && (
        <div className={s.padYears}>
          {Array.from({ length: 10 }, (_, i) => decade + i).map((year) => (
            <button
              key={year}
              type="button"
              disabled={year > now}
              aria-pressed={year === given}
              data-on={year === given || undefined}
              onClick={() => onAnswer(String(year))}
            >
              {year}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Where a player guesses the song that plays. A decade is one tap, a year
 * two; a name is typed. It can be changed until the reveal.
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
      <div className={`${s.pad} ${s.padDecades}`}>
        {DECADES.map((decade) => (
          <button
            key={decade}
            type="button"
            data-on={mine === `${decade}s` || undefined}
            onClick={() => onAnswer(`${decade}s`)}
          >
            {String(decade).slice(2)}s
          </button>
        ))}
      </div>
    );

  if (category !== "artist" && category !== "title")
    return <YearPad mine={mine} onAnswer={onAnswer} />;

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
        placeholder={t("guessText")}
        maxLength={ANSWER_MAX}
        enterKeyHint="send"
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
