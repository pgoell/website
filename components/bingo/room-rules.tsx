"use client";

import { useTranslations } from "next-intl";
import { CLIPS, type RoomView, type Rules } from "@/lib/bingo/types";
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
  room: { host, rules },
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
          {(["closest", "joker"] as const).map((rule) => (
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
          ))}
        </div>
        <p className={s.note}>
          {t("closestNote")} {t("jokerNote")}
        </p>
      </div>
    </>
  );
}
