"use client";

import { useTranslations } from "next-intl";
import { timeline } from "@/lib/bingo/timeline";
import type { RoomView } from "@/lib/bingo/types";
import s from "./bingo.module.css";

/** Everyone's year on one line, and the right one once `year` is given. */
export function Timeline({
  room: { players, spin },
  year,
}: {
  room: RoomView;
  year: number | null;
}) {
  const t = useTranslations("games.bingo.room");
  const line = spin && timeline(players, spin.color, year);
  if (!line) return null;
  const rows = Math.max(...line.points.map((p) => p.row)) + 1;
  return (
    <figure
      className={s.timeline}
      style={{ "--rows": rows } as React.CSSProperties}
      aria-label={t("timeline")}
    >
      {line.at !== null && (
        <b className={s.truth} style={{ left: `${line.at}%` }}>
          {year}
        </b>
      )}
      {line.points.map(({ year: said, names, right, at, label, row }) => (
        <span
          key={said}
          data-right={right ?? undefined}
          style={{ "--row": row } as React.CSSProperties}
        >
          <i style={{ left: `${at}%` }} />
          <em style={{ left: `${label}%` }}>
            {names.join(", ")} <small>{said}</small>
          </em>
        </span>
      ))}
    </figure>
  );
}
