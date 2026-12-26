"use client";

import { useTranslations } from "next-intl";
import type { Hint } from "@/lib/bingo/types";
import s from "./bingo.module.css";

/** The hint for a song nobody seems to know, once there is one. */
export function HintLine({ hint }: { hint: Hint | null }) {
  const t = useTranslations("games.bingo.room.hint");
  return (
    <p className={s.hint} aria-live="polite">
      {hint && (
        <>
          <span className={s.label}>{t("label")}</span>
          {"letters" in hint ? (
            <b data-letters>{hint.letters}</b>
          ) : (
            <b>{t("years", { from: `${hint.from}`, to: `${hint.to}` })}</b>
          )}
        </>
      )}
    </p>
  );
}
