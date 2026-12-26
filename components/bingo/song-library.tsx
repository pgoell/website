"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import { loadPlayerName, savePlayerName } from "@/lib/bingo/client";
import { byArtist, statsOf } from "@/lib/bingo/review";
import { isOtherVersion, linkedTrack, songKey } from "@/lib/bingo/rules";
import {
  GENRE_NAME_MAX,
  type Genre,
  type LibraryAction,
  type LibrarySong,
  NAME_MAX,
  type Suggestion,
} from "@/lib/bingo/types";
import s from "./bingo.module.css";
import { PlayerBar } from "./player-bar";
import { useLibrary } from "./use-library";
import { usePlayer } from "./use-player";

/** What a list is made of: its artists, its decades, who is on it most. */
function Stats({ songs }: { songs: LibrarySong[] }) {
  const t = useTranslations("games.bingo.library.stats");
  const stats = statsOf(songs);
  const peak = Math.max(...stats.decades.map((d) => d.songs));
  return (
    <div className={s.stats}>
      <dl className={s.totals}>
        <div>
          <dt>{t("songs")}</dt>
          <dd>{stats.songs}</dd>
        </div>
        <div>
          <dt>{t("artists")}</dt>
          <dd>{stats.artists}</dd>
        </div>
      </dl>
      <ol className={s.decades} aria-label={t("decades")}>
        {stats.decades.map(({ decade, songs: count }) => (
          <li key={decade}>
            <span>{count}</span>
            <i style={{ height: `${(count / peak) * 64}px` }} />
            <span>{t("decade", { decade: String(decade).slice(2) })}</span>
          </li>
        ))}
      </ol>
      {stats.most.length > 0 && (
        <p className={s.note}>
          {t("most")}{" "}
          {stats.most.map((m) => `${m.artist} ${m.songs}`).join(" · ")}
        </p>
      )}
    </div>
  );
}

/** What the rows need to play a song: which one plays, and the tap. */
interface Listening {
  now: string | null;
  onListen: (id: string) => void;
}

function Listen({ id, now, onListen }: Listening & { id: string }) {
  const t = useTranslations("games.bingo.library");
  return (
    <button type="button" className={s.linkButton} onClick={() => onListen(id)}>
      {t(now === id ? "pause" : "play")}
    </button>
  );
}

/**
 * One song of the list `here`: its year, title and artist are typed over and
 * kept on leaving, and "Lists" opens the lists it is on.
 */
/** How many got the song in the games so far, which makes it easy or hard. */
function Got({ song }: { song: LibrarySong }) {
  const t = useTranslations("games.bingo.library");
  return song.asked > 0 ? (
    <span className={s.note}>
      {t("got", { got: song.got, asked: song.asked })}
    </span>
  ) : null;
}

function SongRow({
  song,
  here,
  more,
  genres,
  onChange,
  listening,
}: {
  song: LibrarySong;
  /** The row above is by the same artist. */
  more: boolean;
  here: string;
  genres: Genre[];
  onChange: (action: LibraryAction) => void;
  listening: Listening;
}) {
  const t = useTranslations("games.bingo.library");
  const [open, setOpen] = useState(false);
  const keep = (part: Partial<LibrarySong>) => {
    const { id, title, artist, year } = { ...song, ...part };
    if (
      title.trim() &&
      artist.trim() &&
      Number.isInteger(year) &&
      (title !== song.title || artist !== song.artist || year !== song.year)
    )
      onChange({ type: "editSong", id, title, artist, year });
  };
  return (
    <li className={s.song} data-more={more || undefined}>
      <input
        className={s.cell}
        defaultValue={song.artist}
        aria-label={t("artist")}
        onBlur={(e) => keep({ artist: e.target.value.trim() })}
      />
      <input
        className={s.cell}
        defaultValue={song.title}
        aria-label={t("songTitle")}
        onBlur={(e) => keep({ title: e.target.value.trim() })}
      />
      <input
        className={s.cell}
        defaultValue={song.year}
        inputMode="numeric"
        maxLength={4}
        aria-label={t("year")}
        onBlur={(e) => keep({ year: Number(e.target.value) })}
      />
      <span className={s.rowActions}>
        <Got song={song} />
        <Listen id={song.id} {...listening} />
        <button
          type="button"
          className={s.linkButton}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {t("onLists", { count: song.genres.length })}
        </button>
        <button
          type="button"
          className={s.linkButton}
          onClick={() =>
            onChange({ type: "listSong", id: song.id, genre: here, on: false })
          }
        >
          {t("remove")}
        </button>
      </span>
      {open && (
        <span className={s.chips}>
          {genres.map((genre) => {
            const on = song.genres.includes(genre.id);
            return (
              <button
                key={genre.id}
                type="button"
                className={s.chip}
                data-on={on || undefined}
                aria-pressed={on}
                // The last list stays; Remove takes the song off for good.
                disabled={on && song.genres.length === 1}
                onClick={() =>
                  onChange({
                    type: "listSong",
                    id: song.id,
                    genre: genre.id,
                    on: !on,
                  })
                }
              >
                {genre.name}
              </button>
            );
          })}
        </span>
      )}
    </li>
  );
}

/** A suggested song: the admin corrects it, picks its lists, and decides. */
function SuggestionRow({
  asked,
  genres,
  onChange,
  listening,
}: {
  asked: Suggestion;
  genres: Genre[];
  onChange: (action: LibraryAction) => void;
  listening: Listening;
}) {
  const t = useTranslations("games.bingo.library");
  const [song, setSong] = useState({
    title: asked.title,
    artist: asked.artist,
    year: String(asked.year),
  });
  const [picked, setPicked] = useState(asked.genres);
  const [open, setOpen] = useState(false);
  const year = Number(song.year);
  return (
    <li className={s.song}>
      <input
        className={s.cell}
        value={song.artist}
        aria-label={t("artist")}
        onChange={(e) => setSong({ ...song, artist: e.target.value })}
      />
      <input
        className={s.cell}
        value={song.title}
        aria-label={t("songTitle")}
        onChange={(e) => setSong({ ...song, title: e.target.value })}
      />
      <input
        className={s.cell}
        value={song.year}
        inputMode="numeric"
        maxLength={4}
        aria-label={t("year")}
        onChange={(e) => setSong({ ...song, year: e.target.value })}
      />
      <span className={s.rowActions}>
        <Listen id={asked.id} {...listening} />
        <button
          type="button"
          className={s.linkButton}
          disabled={
            !song.title.trim() ||
            !song.artist.trim() ||
            !Number.isInteger(year) ||
            picked.length === 0
          }
          onClick={() =>
            onChange({
              type: "acceptSuggestion",
              n: asked.n,
              genres: picked,
              title: song.title,
              artist: song.artist,
              year,
            })
          }
        >
          {t("accept")}
        </button>
        <button
          type="button"
          className={s.linkButton}
          onClick={() => onChange({ type: "rejectSuggestion", n: asked.n })}
        >
          {t("reject")}
        </button>
      </span>
      <span className={s.chips}>
        <span className={s.note}>{t("suggestedBy", { name: asked.by })}</span>
        {genres
          .filter((g) => open || picked.includes(g.id))
          .map((g) => (
            <button
              key={g.id}
              type="button"
              className={s.chip}
              data-on={picked.includes(g.id) || undefined}
              aria-pressed={picked.includes(g.id)}
              onClick={() =>
                setPicked(
                  picked.includes(g.id)
                    ? picked.filter((id) => id !== g.id)
                    : [...picked, g.id],
                )
              }
            >
              {g.name}
            </button>
          ))}
        {!open && (
          <button
            type="button"
            className={s.linkButton}
            onClick={() => setOpen(true)}
          >
            {t("changeLists")}
          </button>
        )}
      </span>
    </li>
  );
}

/** How many suggestions show at first, and more with each press. */
const PAGE = 30;

/** What waits for an admin, by list, one by one or all at once. */
function Suggestions({
  suggestions,
  genres,
  busy,
  onChange,
  listening,
}: {
  suggestions: Suggestion[];
  genres: Genre[];
  busy: boolean;
  onChange: (action: LibraryAction) => void;
  listening: Listening;
}) {
  const t = useTranslations("games.bingo.library");
  const [list, setList] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [asking, setAsking] = useState(false);
  const on = (id: string) => suggestions.filter((s) => s.genres.includes(id));
  const picked = list && on(list).length > 0 ? list : null;
  const waiting = picked ? on(picked) : suggestions;
  const pick = (id: string | null) => {
    setList(id);
    setShown(PAGE);
    setAsking(false);
  };
  return (
    <section className={s.section}>
      <div className={s.head}>
        <h2>{t("suggestions")}</h2>
        <span className={s.label}>{suggestions.length}</span>
      </div>
      {suggestions.length > PAGE && (
        <div className={s.chips}>
          <button
            type="button"
            className={s.chip}
            data-on={picked === null || undefined}
            onClick={() => pick(null)}
          >
            {t("everyList")} · {suggestions.length}
          </button>
          {genres
            .filter((g) => on(g.id).length > 0)
            .map((g) => (
              <button
                key={g.id}
                type="button"
                className={s.chip}
                data-on={picked === g.id || undefined}
                onClick={() => pick(g.id)}
              >
                {g.name} · {on(g.id).length}
              </button>
            ))}
        </div>
      )}
      <ul>
        {waiting.slice(0, shown).map((asked) => (
          <SuggestionRow
            key={asked.n}
            asked={asked}
            genres={genres}
            onChange={onChange}
            listening={listening}
          />
        ))}
      </ul>
      {asking ? (
        <div className={s.actions}>
          <button
            type="button"
            className={s.btn}
            disabled={busy}
            onClick={() => {
              setAsking(false);
              onChange({
                type: "acceptSuggestions",
                ns: waiting.map((asked) => asked.n),
              });
            }}
          >
            {t("acceptAll", { count: waiting.length })}
          </button>
          <button
            type="button"
            className={s.btnQuiet}
            onClick={() => setAsking(false)}
          >
            {t("cancel")}
          </button>
        </div>
      ) : (
        <p className={s.rowActions}>
          {waiting.length > shown && (
            <button
              type="button"
              className={s.linkButton}
              onClick={() => setShown(shown + PAGE)}
            >
              {t("showMore", { count: waiting.length - shown })}
            </button>
          )}
          {waiting.length > 1 && (
            <button
              type="button"
              className={s.linkButton}
              onClick={() => setAsking(true)}
            >
              {t("acceptAll", { count: waiting.length })}
            </button>
          )}
        </p>
      )}
    </section>
  );
}

/**
 * The song lists. Anyone reads them and suggests songs from Spotify. An
 * admin (someone signed in) decides on the suggestions and edits: corrects
 * or removes songs, finds new ones, and makes, renames or deletes lists.
 */
export function SongLibrary() {
  const t = useTranslations("games.bingo.library");
  const { library, found, sent, busy, error, change, search, suggestOne } =
    useLibrary();
  const player = usePlayer(null);
  // The track asked for, which starts once the player is there.
  const [wanted, setWanted] = useState<string | null>(null);
  const { device, play } = player;
  useEffect(() => {
    if (device && wanted) void play(wanted);
  }, [device, wanted, play]);
  const listening: Listening = {
    now: player.now && !player.now.paused ? wanted : null,
    onListen: (id) => {
      if (player.state === "off") player.connect();
      else player.wake();
      if (id === wanted) player.toggle();
      else setWanted(id);
    },
  };
  const [by, setBy] = useState("");
  useEffect(() => setBy(loadPlayerName()), []);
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
  const on = (id: string) =>
    library.songs.filter((song) => song.genres.includes(id));
  const songs = genre ? byArtist(on(genre.id)) : [];
  const listed = new Set(songs.map((song) => song.id));
  // Songs the lists have as another Spotify track.
  const known = new Map(library.songs.map((song) => [songKey(song), song.id]));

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
              {g.name} · {on(g.id).length}
            </button>
          ))}
        </div>
        {library.admin && (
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
        )}
      </div>
      {error && <p className={s.error}>{t(`errors.${error}`)}</p>}
      {!library.admin && <p className={s.note}>{t("suggestHint")}</p>}
      <details className={s.rules}>
        <summary>{t("rulesTitle")}</summary>
        <ol>
          {(["known", "original", "year", "once", "fits"] as const).map(
            (rule) => (
              <li key={rule}>{t(`rules.${rule}`)}</li>
            ),
          )}
        </ol>
      </details>
      {player.state === "error" && (
        <p className={s.error}>{t("playerError")}</p>
      )}

      {library.suggestions.length > 0 && (
        <Suggestions
          suggestions={library.suggestions}
          genres={library.genres}
          busy={busy}
          onChange={change}
          listening={listening}
        />
      )}
      {library.rejected.length > 0 && (
        <details className={s.rules}>
          <summary>{t("rejected", { count: library.rejected.length })}</summary>
          <ul className={s.songs}>
            {library.rejected.map((asked) => (
              <li key={asked.n} className={s.song}>
                <span className={s.cell}>{asked.artist}</span>
                <span className={s.cell}>{asked.title}</span>
                <span className={s.cell}>{asked.year}</span>
                <span className={s.rowActions}>
                  <Listen id={asked.id} {...listening} />
                  <button
                    type="button"
                    className={s.linkButton}
                    disabled={busy}
                    onClick={() =>
                      change({ type: "restoreSuggestion", n: asked.n })
                    }
                  >
                    {t("restore")}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {genre && (
        <section className={s.section} key={genre.id}>
          <div className={s.head}>
            {library.admin ? (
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
            ) : (
              <h2>{genre.name}</h2>
            )}
            <span className={s.label}>
              {t("count", { count: songs.length })}
            </span>
          </div>

          {!library.admin && (
            <input
              className={s.input}
              value={by}
              onChange={(e) => setBy(e.target.value)}
              placeholder={t("yourName")}
              maxLength={NAME_MAX}
              autoComplete="nickname"
              aria-label={t("yourName")}
            />
          )}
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
              placeholder={t(
                library.admin ? "searchPlaceholder" : "linkPlaceholder",
              )}
              aria-label={t(
                library.admin ? "searchPlaceholder" : "linkPlaceholder",
              )}
            />
            <button
              type="submit"
              className={s.btnQuiet}
              disabled={
                busy || (library.admin ? !query.trim() : !linkedTrack(query))
              }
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
                  ) : sent.includes(`${hit.id} ${genre.id}`) ? (
                    <span className={s.label}>{t("suggested")}</span>
                  ) : (known.get(songKey(hit)) ?? hit.id) !== hit.id ? (
                    <span className={s.label}>{t("twin")}</span>
                  ) : isOtherVersion(hit.title) && !library.admin ? (
                    <span className={s.label}>{t("version")}</span>
                  ) : !library.admin ? (
                    <button
                      type="button"
                      className={s.linkButton}
                      disabled={busy || !by.trim()}
                      onClick={() => {
                        savePlayerName(by);
                        void suggestOne({ ...hit, genre: genre.id, by });
                      }}
                    >
                      {t("suggest")}
                    </button>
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
              {found.length > 0 && library.admin && (
                <li className={s.note}>{t("yearHint")}</li>
              )}
            </ul>
          )}

          {songs.length > 0 && <Stats songs={songs} />}

          <ul className={s.songs}>
            {songs.map((song, i) =>
              library.admin ? (
                <SongRow
                  key={`${song.id}${song.year}${song.title}${song.artist}`}
                  song={song}
                  here={genre.id}
                  more={songs[i - 1]?.artist === song.artist}
                  genres={library.genres}
                  onChange={change}
                  listening={listening}
                />
              ) : (
                <li
                  key={song.id}
                  className={s.song}
                  data-more={songs[i - 1]?.artist === song.artist || undefined}
                >
                  <span className={s.cell}>{song.artist}</span>
                  <span className={s.cell}>{song.title}</span>
                  <span className={s.cell}>{song.year}</span>
                  <Got song={song} />
                </li>
              ),
            )}
          </ul>
          {songs.length === 0 && <p className={s.note}>{t("empty")}</p>}

          {!library.admin ? null : asking ? (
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
                {t("deleteConfirm", { name: genre.name })}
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
      {player.now && (
        <PlayerBar
          player={player}
          title={player.now.title}
          artist={player.now.artist}
          cover={player.now.cover}
        />
      )}
    </div>
  );
}
