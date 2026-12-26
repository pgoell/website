"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import { listHostPlaylists } from "@/lib/bingo/client";
import type { HostPlaylist, RoomView } from "@/lib/bingo/types";
import s from "./bingo.module.css";
import type { PlaylistError } from "./use-room";

const SHOWN_PLAYLISTS = 8;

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
 * What the songs come from: our lists (with decades for all or for one), or a
 * Spotify playlist the host loads. The host chooses; the rest read.
 */
export function RoomSongs({
  room,
  setGenres,
  setDecades,
  setPlaylist,
  clearPlaylist,
  forget,
}: {
  room: RoomView;
  setGenres: (genres: string[]) => void;
  setDecades: (decades: RoomView["decades"]) => void;
  setPlaylist: (url: string) => Promise<PlaylistError | null>;
  clearPlaylist: () => Promise<void>;
  forget: () => void;
}) {
  const t = useTranslations("games.bingo.room");
  const name = useDecadeName();
  const { genreList, genres, decades, playlist } = room;
  const [mode, setMode] = useState<"lists" | "playlist">(
    playlist ? "playlist" : "lists",
  );
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [playlistError, setPlaylistError] = useState<PlaylistError | null>(
    null,
  );
  const [mine, setMine] = useState<HostPlaylist[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState(Object.keys(decades.lists).length > 0);
  const [asking, setAsking] = useState(false);
  const lists = genreList.filter((genre) => genres.includes(genre.id));

  useEffect(() => {
    if (playlist) setMode("playlist");
  }, [playlist]);

  // Fetch the host's own Spotify playlists once when they open the playlist tab.
  useEffect(() => {
    if (!room.host || mode !== "playlist" || mine !== null) return;
    let active = true;
    listHostPlaylists(room.code)
      .then((found) => {
        if (active) setMine(found);
      })
      .catch(() => {
        if (active) setMine([]);
      });
    return () => {
      active = false;
    };
  }, [room.host, room.code, mode, mine]);

  if (!room.host) {
    if (playlist)
      return (
        <div className={s.field}>
          <span className={s.label}>{t("playlist.label")}</span>
          <div className={s.chips}>
            <span className={s.chip} data-on>
              {[playlist.name, ...decades.all.map(name)].join(" · ")}
            </span>
          </div>
        </div>
      );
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
  }

  const load = async (target: string) => {
    setLoading(true);
    setPlaylistError(null);
    const err = await setPlaylist(target);
    setLoading(false);
    if (err) setPlaylistError(err);
    else setUrl("");
  };

  const offered = [...new Set(lists.flatMap((list) => list.decades))].sort(
    (a, b) => a - b,
  );
  const visibleMine = showAll
    ? (mine ?? [])
    : (mine ?? []).slice(0, SHOWN_PLAYLISTS);
  const hiddenMine = (mine?.length ?? 0) - visibleMine.length;

  return (
    <>
      <div className={s.field}>
        <span className={s.label}>{t("playlist.source")}</span>
        <div className={s.chips}>
          <button
            type="button"
            className={s.chip}
            data-on={mode === "lists" || undefined}
            aria-pressed={mode === "lists"}
            disabled={loading}
            onClick={() => {
              setMode("lists");
              setPlaylistError(null);
              if (playlist) void clearPlaylist();
            }}
          >
            {t("playlist.ourLists")}
          </button>
          <button
            type="button"
            className={s.chip}
            data-on={mode === "playlist" || undefined}
            aria-pressed={mode === "playlist"}
            disabled={loading}
            onClick={() => setMode("playlist")}
          >
            {t("playlist.spotifyPlaylist")}
          </button>
        </div>
      </div>

      {mode === "playlist" ? (
        <>
          <form
            className={s.field}
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (url.trim()) void load(url);
            }}
          >
            <label className={s.label} htmlFor="bingo-playlist-url">
              {t("playlist.linkLabel")}
            </label>
            <div className={s.guess}>
              <input
                id="bingo-playlist-url"
                className={s.input}
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  if (playlistError) setPlaylistError(null);
                }}
                placeholder={t("playlist.placeholder")}
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="submit"
                className={s.btnQuiet}
                disabled={loading || !url.trim()}
              >
                {loading ? t("playlist.loading") : t("playlist.load")}
              </button>
            </div>
            {playlistError && (
              <p className={s.error}>{t(`playlist.errors.${playlistError}`)}</p>
            )}
          </form>

          {visibleMine.length > 0 && (
            <div className={s.field}>
              <span className={s.label}>{t("playlist.yours")}</span>
              <div className={s.chips}>
                {visibleMine.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={s.chip}
                    data-on={playlist?.id === item.id || undefined}
                    aria-pressed={playlist?.id === item.id}
                    disabled={loading}
                    onClick={() => void load(item.id)}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
              {hiddenMine > 0 && (
                <p className={s.note}>
                  <button
                    type="button"
                    className={s.linkButton}
                    onClick={() => setShowAll(true)}
                  >
                    {t("playlist.showMore", { count: hiddenMine })}
                  </button>
                </p>
              )}
            </div>
          )}

          {playlist ? (
            <>
              <div className={s.field}>
                <span className={s.label}>{t("playlist.label")}</span>
                <div className={s.chips}>
                  <span className={s.chip} data-on>
                    {playlist.name}
                  </span>
                </div>
              </div>
              {playlist.decades.length > 1 && (
                <div className={s.field}>
                  <span className={s.label}>{t("decades")}</span>
                  <DecadeChips
                    offered={playlist.decades}
                    chosen={decades.all}
                    none={t("everyDecade")}
                    onChange={(all) => setDecades({ all, lists: {} })}
                  />
                </div>
              )}
              {playlist.known < playlist.total && (
                <p className={s.note}>
                  {playlist.known === 0
                    ? t("playlist.knownNone")
                    : t("playlist.knownSome", {
                        known: playlist.known,
                        total: playlist.total,
                      })}
                </p>
              )}
            </>
          ) : (
            <p className={s.note}>{t("playlist.hint")}</p>
          )}
        </>
      ) : (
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
        </>
      )}

      {(mode === "lists" || playlist) && (
        <>
          <p className={room.songs === 0 ? s.error : s.note}>
            {room.songs === 0
              ? t("noSongs")
              : t("songs", { count: room.songs })}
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
      )}
    </>
  );
}
