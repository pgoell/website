"use client";

import { useTranslations } from "next-intl";
import {
  CLIPS,
  PATTERNS,
  type RoomView,
  type Rules,
  SIZES,
  TEAMS,
} from "@/lib/bingo/types";
import s from "./bingo.module.css";

/** One choice out of a few, as chips. */
function Choice<T extends string | number>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: [T, string][];
  value: T;
  onPick: (value: T) => void;
}) {
  return (
    <div className={s.field}>
      <span className={s.label}>{label}</span>
      <div className={s.chips}>
        {options.map(([option, name]) => (
          <button
            key={option}
            type="button"
            className={s.chip}
            data-on={option === value || undefined}
            aria-pressed={option === value}
            onClick={() => onPick(option)}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** How the room plays. The host chooses; the rest read what is special. */
export function RoomRules({
  room: { host, rules, phase },
  setRules,
}: {
  room: RoomView;
  setRules: (rules: Rules) => void;
}) {
  const t = useTranslations("games.bingo.room.rules");
  const set = (part: Partial<Rules>) => setRules({ ...rules, ...part });

  if (!host) {
    const special = [
      rules.start === "random" && t("startShown"),
      rules.clip > 0 && t("clipShown", { seconds: rules.clip }),
      rules.level === "easy" && t("easySongs"),
      rules.level === "hard" && t("hardSongs"),
      rules.size !== 5 && t("sizeSquares", { size: rules.size }),
      rules.pattern !== "line" && t(`pattern.${rules.pattern}`),
      rules.teams > 0 && t("teamsCount", { count: rules.teams }),
      rules.hints && t("hints"),
      rules.double && t("double"),
      rules.pick && t("pick"),
      rules.closest && t("closest"),
      rules.joker && t("joker"),
    ].filter((rule) => rule !== false);
    return special.length === 0 ? null : (
      <div className={s.field}>
        <span className={s.label}>{t("extra")}</span>
        <div className={s.chips}>
          {special.map((rule) => (
            <span key={rule} className={s.chip} data-on>
              {rule}
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <>
      {/* A round keeps its cards and teams: only the lobby has these. */}
      {phase === "lobby" && (
        <>
          <div className={s.field}>
            <Choice
              label={t("teams")}
              options={TEAMS.map((count) => [
                count,
                count === 0 ? t("teams0") : String(count),
              ])}
              value={rules.teams}
              onPick={(teams) => set({ teams })}
            />
            <p className={s.note}>{t("teamsNote")}</p>
          </div>
          <Choice
            label={t("size")}
            options={SIZES.map((size) => [size, t("sizeSquares", { size })])}
            value={rules.size}
            onPick={(size) => set({ size })}
          />
          <Choice
            label={t("patternLabel")}
            options={PATTERNS.map((pattern) => [
              pattern,
              t(`pattern.${pattern}`),
            ])}
            value={rules.pattern}
            onPick={(pattern) => set({ pattern })}
          />
        </>
      )}
      <Choice
        label={t("start")}
        options={[
          ["beginning", t("startBeginning")],
          ["random", t("startRandom")],
        ]}
        value={rules.start}
        onPick={(start) => set({ start })}
      />
      <Choice
        label={t("clip")}
        options={CLIPS.map((clip) => [
          clip,
          clip === 0 ? t("clip0") : t("clipSeconds", { seconds: clip }),
        ])}
        value={rules.clip}
        onPick={(clip) => set({ clip })}
      />
      <div className={s.field}>
        <Choice
          label={t("level")}
          options={[
            ["mixed", t("levelMixed")],
            ["easy", t("levelEasy")],
            ["hard", t("levelHard")],
          ]}
          value={rules.level}
          onPick={(level) => set({ level })}
        />
        <p className={s.note}>{t("levelNote")}</p>
      </div>
      <div className={s.field}>
        <span className={s.label}>{t("extra")}</span>
        <div className={s.chips}>
          {(["hints", "double", "pick", "closest", "joker"] as const).map(
            (rule) => (
              <button
                key={rule}
                type="button"
                className={s.chip}
                data-on={rules[rule] || undefined}
                aria-pressed={rules[rule]}
                onClick={() => set({ [rule]: !rules[rule] })}
              >
                {t(rule)}
              </button>
            ),
          )}
        </div>
        <p className={s.note}>
          {t("hintsNote")} {t("doubleNote")} {t("pickNote")} {t("closestNote")}{" "}
          {t("jokerNote")}
        </p>
      </div>
    </>
  );
}
