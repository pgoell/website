"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import type { RoomView } from "@/lib/bingo/types";
import s from "./bingo.module.css";

/** "80s": the decades as chips and labels show them. */
function useDecadeName() {
  const t = useTranslations("games.bingo.library.stats");
  return (decade: number) => t("decade", { decade: String(decade).slice(2) });
}

/**
 * Decades to switch on and off. None chosen is the first chip: every decade,
 * or for a single list what holds for all.
 */
function DecadeChips({
  offered,
  chosen,
  none,
  onChange,
}: {
  offered: number[];
  chosen: number[];
  none: string;
  onChange: (decades: number[]) => void;
}) {
  const name = useDecadeName();
  return (
    <div className={s.chips}>
      <button
        type="button"
        className={s.chip}
        data-on={chosen.length === 0 || undefined}
        aria-pressed={chosen.length === 0}
        onClick={() => onChange([])}
      >
        {none}
      </button>
      {offered.map((decade) => {
        const on = chosen.includes(decade);
        return (
          <button
            key={decade}
            type="button"
            className={s.chip}
            data-on={on || undefined}
            aria-pressed={on}
            onClick={() =>
              onChange(
                on
                  ? chosen.filter((d) => d !== decade)
                  : [...chosen, decade].sort((a, b) => a - b),
              )
            }
          >
            {name(decade)}
          </button>
        );
      })}
    </div>
  );
}

/**
 * What the songs come from: lists, and decades for all of them or for one.
 * The host chooses; the rest read.
 */
export function RoomSongs({
  room,
  setGenres,
  setDecades,
  forget,
}: {
  room: RoomView;
  setGenres: (genres: string[]) => void;
  setDecades: (decades: RoomView["decades"]) => void;
  forget: () => void;
}) {
  const t = useTranslations("games.bingo.room");
  const name = useDecadeName();
  const { genreList, genres, decades } = room;
  const [open, setOpen] = useState(Object.keys(decades.lists).length > 0);
  const [asking, setAsking] = useState(false);
  const lists = genreList.filter((genre) => genres.includes(genre.id));

  if (!room.host)
    return (
      <div className={s.field}>
        <span className={s.label}>{t("genres")}</span>
        <div className={s.chips}>
          {lists.map((list) => {
            const own = decades.lists[list.id] ?? decades.all;
            return (
              <span key={list.id} className={s.chip} data-on>
                {[list.name, ...own.map(name)].join(" · ")}
              </span>
            );
          })}
        </div>
      </div>
    );

  const offered = [...new Set(lists.flatMap((list) => list.decades))].sort(
    (a, b) => a - b,
  );
  return (
    <>
      <div className={s.field}>
        <span className={s.label}>{t("genres")}</span>
        <div className={s.chips}>
          {genreList.map(({ id, name: title }) => {
            const on = genres.includes(id);
            return (
              <button
                key={id}
                type="button"
                className={s.chip}
                data-on={on || undefined}
                aria-pressed={on}
                // The last list stays: a room plays from at least one.
                disabled={on && lists.length === 1}
                onClick={() =>
                  setGenres(
                    on ? genres.filter((g) => g !== id) : [...genres, id],
                  )
                }
              >
                {title}
              </button>
            );
          })}
        </div>
      </div>
      <div className={s.field}>
        <span className={s.label}>{t("decades")}</span>
        <DecadeChips
          offered={offered}
          chosen={decades.all}
          none={t("everyDecade")}
          onChange={(all) => setDecades({ ...decades, all })}
        />
        <p className={s.note}>
          <button
            type="button"
            className={s.linkButton}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {t("decadesPerList")}
          </button>
        </p>
      </div>
      {open &&
        lists.map((list) => (
          <div key={list.id} className={s.field}>
            <span className={s.label}>{list.name}</span>
            <DecadeChips
              offered={list.decades}
              chosen={decades.lists[list.id] ?? []}
              none={t("asAbove")}
              onChange={(own) =>
                setDecades({
                  ...decades,
                  lists: { ...decades.lists, [list.id]: own },
                })
              }
            />
          </div>
        ))}
      <p className={room.songs === 0 ? s.error : s.note}>
        {room.songs === 0 ? t("noSongs") : t("songs", { count: room.songs })}
        {room.songs > 0 && ` · ${t("fresh", { count: room.fresh })}`}
      </p>
      {room.fresh < room.songs &&
        (asking ? (
          <div className={s.field}>
            <p className={s.note}>{t("forget.confirm")}</p>
            <div className={s.actions}>
              <button
                type="button"
                className={s.btnQuiet}
                onClick={() => {
                  setAsking(false);
                  forget();
                }}
              >
                {t("forget.yes")}
              </button>
              <button
                type="button"
                className={s.btnQuiet}
                onClick={() => setAsking(false)}
              >
                {t("forget.no")}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className={s.btnQuiet}
            onClick={() => setAsking(true)}
          >
            {t("forget.ask")}
          </button>
        ))}
    </>
  );
}
