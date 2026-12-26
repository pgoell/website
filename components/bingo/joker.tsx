"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { CATEGORY, COLORS, type Color } from "@/lib/bingo/types";
import s from "./bingo.module.css";

/** Swaps the colour of this spin for another, once a round. */
export function Joker({
  color,
  onPlay,
}: {
  /** The colour of the spin. */
  color: Color;
  onPlay: (color: Color) => void;
}) {
  const t = useTranslations("games.bingo");
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button
        type="button"
        className={s.btnQuiet}
        onClick={() => setOpen(true)}
      >
        {t("room.joker.play")}
      </button>
    );
  return (
    <div className={s.field}>
      <p className={s.note}>{t("room.joker.choose")}</p>
      <div className={s.swap}>
        {COLORS.filter((c) => c !== color).map((c) => (
          <button
            key={c}
            type="button"
            data-color={c}
            onClick={() => onPlay(c)}
          >
            {t(`categories.${CATEGORY[c]}`)}
          </button>
        ))}
      </div>
      <p className={s.note}>
        <button
          type="button"
          className={s.linkButton}
          onClick={() => setOpen(false)}
        >
          {t("room.joker.keep")}
        </button>
      </p>
    </div>
  );
}
