"use client";

import { useTranslations } from "next-intl";
import type { RoomView } from "@/lib/bingo/types";
import s from "./bingo.module.css";

/** The teams in the lobby, to join one with a tap. */
export function Teams({
  room: { rules, players },
  onJoin,
}: {
  room: RoomView;
  onJoin: (team: number) => void;
}) {
  const t = useTranslations("games.bingo.room");
  if (rules.teams === 0) return null;
  const mine = players.find((p) => p.me)?.team;
  return (
    <div className={s.field}>
      <span className={s.label}>{t("chooseTeam")}</span>
      <div className={s.teams}>
        {Array.from({ length: rules.teams }, (_, team) => (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: a team is its number
            key={team}
            type="button"
            data-on={team === mine || undefined}
            aria-pressed={team === mine}
            onClick={() => onJoin(team)}
          >
            <strong>{t("team", { n: team + 1 })}</strong>
            <span>
              {players
                .filter((p) => p.team === team)
                .map((p) => p.name)
                .join(", ") || t("teamEmpty")}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
