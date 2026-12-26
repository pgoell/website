"use client";

import { useTranslations } from "next-intl";
import type { RoomView } from "@/lib/bingo/types";
import s from "./bingo.module.css";
import { useSideNames } from "./party";

/** Which list the next song comes from, and who says so. */
export function PickList({
  room: { pick, players, genreList, genres },
  onPick,
}: {
  room: RoomView;
  /** Without it, as on the television, the lists do not show. */
  onPick?: (genre: string) => void;
}) {
  const t = useTranslations("games.bingo.room.pick");
  const names = useSideNames();
  const picker = pick && players[pick.seat];
  if (!picker) return null;
  const me = players.find((p) => p.me);
  const mine = picker.me || (picker.team !== null && picker.team === me?.team);
  const picked = genreList.find((genre) => genre.id === pick.genre)?.name;
  const name = names([picker]);
  if (!mine || !onPick)
    return (
      <p className={s.note}>
        {picked ? t("picked", { name, list: picked }) : t("waiting", { name })}
      </p>
    );
  return (
    <div className={s.field}>
      <span className={s.label}>{t("yours")}</span>
      <div className={s.chips}>
        {genreList
          .filter((genre) => genres.includes(genre.id))
          .map((genre) => (
            <button
              key={genre.id}
              type="button"
              className={s.chip}
              data-on={genre.id === pick.genre || undefined}
              aria-pressed={genre.id === pick.genre}
              onClick={() => onPick(genre.id)}
            >
              {genre.name}
            </button>
          ))}
      </div>
    </div>
  );
}
