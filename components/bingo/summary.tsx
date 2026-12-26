"use client";

import { useFormatter, useTranslations } from "next-intl";
import { type Best, summarize } from "@/lib/bingo/summary";
import type { RoomView, Song } from "@/lib/bingo/types";
import s from "./bingo.module.css";
import { useSideNames } from "./party";

/** On the television only this many songs a line, so that it fits. */
const TV_SONGS = 2;

/** The round that just ended, shown in the lobby until the next one. */
export function Summary({
  room: { heard, players, round },
  tv = false,
}: {
  room: RoomView;
  /** For the big screen: without the list of all songs. */
  tv?: boolean;
}) {
  const t = useTranslations("games.bingo.summary");
  const format = useFormatter();
  const sides = useSideNames();
  if (heard.length === 0 || players.length === 0) return null;

  const { most, streak, fastest, nobody, everybody } = summarize(
    heard,
    players.length,
  );
  const winners = players.filter((p) => p.won);
  const names = (seats: number[]) =>
    seats.map((seat) => players[seat]?.name).join(", ");
  const best = ({ seats, count }: Best) => `${names(seats)} · ${count}`;
  const songs = (list: Song[]) => {
    const shown = tv ? list.slice(0, TV_SONGS) : list;
    const more = list.length - shown.length;
    return (
      shown.map((song) => `${song.artist} – ${song.title}`).join(" · ") +
      (more > 0 ? ` · +${more}` : "")
    );
  };
  const lines: [string, string][] = [];
  if (most) lines.push([t("most"), best(most)]);
  if (streak) lines.push([t("streak"), best(streak)]);
  if (fastest)
    lines.push([
      t("fastest"),
      t("fastestIn", {
        name: names([fastest.seat]),
        seconds: format.number(fastest.ms / 1000, {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }),
        title: fastest.song.title,
      }),
    ]);
  if (everybody.length > 0) lines.push([t("everybody"), songs(everybody)]);
  if (nobody.length > 0) lines.push([t("nobody"), songs(nobody)]);

  return (
    <section className={s.summary}>
      <h2>
        {winners.length > 0
          ? t("won", { names: sides(winners), round })
          : t("over", { round })}
      </h2>
      <dl>
        {lines.map(([what, value]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {!tv && (
        <details className={s.rules}>
          <summary>{t("all", { count: heard.length })}</summary>
          <ul className={s.allSongs}>
            {[...heard].reverse().map(({ color, song, right }, i) => (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: the round is over
                key={i}
                data-color={color}
              >
                <strong>
                  {song
                    ? `${song.artist} – ${song.title} (${song.year})`
                    : t("noSong")}
                </strong>
                <span>
                  {right.length > 0 ? names(right) : t("nobodyGotIt")}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
