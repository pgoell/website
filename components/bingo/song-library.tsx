"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import {
  GENRE_NAME_MAX,
  type Genre,
  type LibraryAction,
  type LibrarySong,
} from "@/lib/bingo/types";
import s from "./bingo.module.css";
import { useLibrary } from "./use-library";

/** One song: its year, title and artist are typed over and kept on leaving. */
function SongRow({
  song,
  genres,
  onChange,
}: {
  song: LibrarySong;
  genres: Genre[];
  onChange: (action: LibraryAction) => void;
}) {
  const t = useTranslations("games.bingo.library");
  const keep = (part: Partial<LibrarySong>) => {
    const next = { ...song, ...part };
    if (
      next.title.trim() &&
      next.artist.trim() &&
      Number.isInteger(next.year) &&
      JSON.stringify(next) !== JSON.stringify(song)
    )
      onChange({ type: "editSong", ...next });
  };
  return (
    <li className={s.song}>
      <input
        className={s.cell}
        defaultValue={song.year}
        inputMode="numeric"
        maxLength={4}
        aria-label={t("year")}
        onBlur={(e) => keep({ year: Number(e.target.value) })}
      />
      <input
        className={s.cell}
        defaultValue={song.title}
        aria-label={t("songTitle")}
        onBlur={(e) => keep({ title: e.target.value.trim() })}
      />
      <input
        className={s.cell}
        defaultValue={song.artist}
        aria-label={t("artist")}
        onBlur={(e) => keep({ artist: e.target.value.trim() })}
      />
      <select
        className={s.cell}
        value={song.genre}
        aria-label={t("moveTo")}
        onChange={(e) => keep({ genre: e.target.value })}
      >
        {genres.map((genre) => (
          <option key={genre.id} value={genre.id}>
            {genre.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        className={s.linkButton}
        onClick={() => onChange({ type: "removeSong", id: song.id })}
      >
        {t("remove")}
      </button>
    </li>
  );
}

/**
 * The editor for the song lists: pick a list, correct or remove its songs,
 * find new ones on Spotify, and make, rename or delete lists.
 */
export function SongLibrary() {
  const t = useTranslations("games.bingo.library");
  const { library, found, busy, error, change, search } = useLibrary();
  const [picked, setPicked] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [query, setQuery] = useState("");
  const [asking, setAsking] = useState(false);

  if (!library)
    return (
      <div className={s.game}>
        <p className={error ? s.error : s.note}>
          {error ? t(`errors.${error}`) : t("loading")}
        </p>
      </div>
    );

  const genre =
    library.genres.find((g) => g.id === picked) ?? library.genres[0];
  const songs = library.songs.filter((song) => song.genre === genre?.id);
  const listed = new Set(library.songs.map((song) => song.id));

  return (
    <div className={s.game} data-wide>
      <div className={s.field}>
        <span className={s.label}>{t("lists")}</span>
        <div className={s.chips}>
          {library.genres.map((g) => (
            <button
              key={g.id}
              type="button"
              className={s.chip}
              data-on={g.id === genre?.id || undefined}
              onClick={() => {
                setPicked(g.id);
                setAsking(false);
              }}
            >
              {g.name} ·{" "}
              {library.songs.filter((song) => song.genre === g.id).length}
            </button>
          ))}
        </div>
        <form
          className={s.guess}
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void change({ type: "addGenre", name: newName }).then(() =>
              setNewName(""),
            );
          }}
        >
          <input
            className={s.input}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={t("newList")}
            maxLength={GENRE_NAME_MAX}
            aria-label={t("newList")}
          />
          <button
            type="submit"
            className={s.btnQuiet}
            disabled={busy || !newName.trim()}
          >
            {t("addList")}
          </button>
        </form>
      </div>
      {error && <p className={s.error}>{t(`errors.${error}`)}</p>}

      {genre && (
        <section className={s.section} key={genre.id}>
          <div className={s.head}>
            <input
              className={s.listName}
              defaultValue={genre.name}
              maxLength={GENRE_NAME_MAX}
              aria-label={t("listName")}
              onBlur={(e) => {
                const name = e.target.value.trim();
                if (name && name !== genre.name)
                  void change({ type: "renameGenre", id: genre.id, name });
              }}
            />
            <span className={s.label}>
              {t("count", { count: songs.length })}
            </span>
          </div>

          <form
            className={s.guess}
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (query.trim()) void search(query);
            }}
          >
            <input
              className={s.input}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("searchPlaceholder")}
              aria-label={t("search")}
            />
            <button
              type="submit"
              className={s.btnQuiet}
              disabled={busy || !query.trim()}
            >
              {t("search")}
            </button>
          </form>
          {found && (
            <ul className={s.found}>
              {found.length === 0 && <li className={s.note}>{t("nothing")}</li>}
              {found.map((hit) => (
                <li key={hit.id}>
                  <span>
                    {hit.title}
                    <small>
                      {hit.artist} · {hit.year}
                    </small>
                  </span>
                  {listed.has(hit.id) ? (
                    <span className={s.label}>{t("listed")}</span>
                  ) : (
                    <button
                      type="button"
                      className={s.linkButton}
                      disabled={busy}
                      onClick={() =>
                        change({ type: "addSong", ...hit, genre: genre.id })
                      }
                    >
                      {t("add")}
                    </button>
                  )}
                </li>
              ))}
              {found.length > 0 && <li className={s.note}>{t("yearHint")}</li>}
            </ul>
          )}

          <ul className={s.songs}>
            {songs.map((song) => (
              <SongRow
                key={`${song.id}${song.year}${song.title}${song.artist}`}
                song={song}
                genres={library.genres}
                onChange={change}
              />
            ))}
          </ul>
          {songs.length === 0 && <p className={s.note}>{t("empty")}</p>}

          {asking ? (
            <div className={s.actions}>
              <button
                type="button"
                className={s.btn}
                onClick={() => {
                  setAsking(false);
                  setPicked(null);
                  void change({ type: "removeGenre", id: genre.id });
                }}
              >
                {t("deleteConfirm", { name: genre.name, count: songs.length })}
              </button>
              <button
                type="button"
                className={s.btnQuiet}
                onClick={() => setAsking(false)}
              >
                {t("keep")}
              </button>
            </div>
          ) : (
            <p className={s.note}>
              <button
                type="button"
                className={s.linkButton}
                onClick={() => setAsking(true)}
              >
                {t("deleteList")}
              </button>
            </p>
          )}
        </section>
      )}
    </div>
  );
}
