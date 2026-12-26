"use client";

import { useTranslations } from "next-intl";
import { REACTIONS, type Reaction } from "@/lib/bingo/types";
import s from "./bingo.module.css";
import type { Float } from "./use-room";

/** The emojis everyone sent, on their way up the screen. */
export function Floats({ floats }: { floats: Float[] }) {
  return (
    <div className={s.floats} aria-hidden="true">
      {floats.map(({ id, left, emoji, name }) => (
        <span key={id} style={{ left: `${left}%` }}>
          {emoji}
          <small>{name}</small>
        </span>
      ))}
    </div>
  );
}

export function ReactionBar({
  onReact,
}: {
  onReact: (emoji: Reaction) => void;
}) {
  const t = useTranslations("games.bingo.room");
  return (
    <fieldset className={s.reactions} aria-label={t("react")}>
      {REACTIONS.map((emoji) => (
        <button key={emoji} type="button" onClick={() => onReact(emoji)}>
          {emoji}
        </button>
      ))}
    </fieldset>
  );
}
