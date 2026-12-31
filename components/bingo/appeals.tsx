"use client";

import { useTranslations } from "next-intl";
import { CATEGORY, type PlayerView, VOTES, type Vote } from "@/lib/bingo/types";
import s from "./bingo.module.css";

export function Appeals({
  players,
  onVote,
}: {
  players: PlayerView[];
  onVote: (seat: number, vote: Vote) => void;
}) {
  const t = useTranslations("games.bingo");
  const open = players.flatMap((p, seat) =>
    !p.me && p.appeal?.state === "open" ? [{ p, seat, appeal: p.appeal }] : [],
  );
  if (open.length === 0) return null;
  return (
    <div className={s.appeals} aria-live="polite">
      {open.map(({ p, seat, appeal }) => (
        <section
          key={seat}
          className={s.appealCard}
          data-asked={appeal.mine === null || undefined}
        >
          <div className={s.head}>
            <span className={s.appealTag}>{t("room.appeal.tag")}</span>
            <span className={s.label}>
              {t("room.appeal.votes", { cast: appeal.cast, of: appeal.of })}
            </span>
          </div>
          <p>
            <strong>{t("room.appeal.wants", { name: p.name })}</strong>
            <span className={s.note}>
              “{p.answer ?? t("room.noGuess")}”
              {p.joker &&
                ` · ${t("room.jokerPlayed", {
                  category: t(`categories.${CATEGORY[p.joker]}`),
                })}`}
            </span>
          </p>
          <div className={s.appealVotes}>
            {VOTES.map((vote) => (
              <button
                key={vote}
                type="button"
                className={s.chip}
                data-on={appeal.mine === vote || undefined}
                onClick={() => onVote(seat, vote)}
              >
                {t(`room.appeal.${vote}`)}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
