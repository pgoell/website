"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import { loadPlayerName } from "@/lib/bingo/client";
import {
  CATEGORY,
  COLORS,
  type Color,
  type Genre,
  NAME_MAX,
  type PlayerView,
  VOTES,
  type Vote,
} from "@/lib/bingo/types";
import s from "./bingo.module.css";
import { BingoCard } from "./bingo-card";
import { Countdown, Guess } from "./guess";
import { PlayerBar } from "./player-bar";
import { usePlayer } from "./use-player";
import { useRoom } from "./use-room";
import { Wheel } from "./wheel";

function Players({
  players,
  playing,
  onJudge,
  onAppeal,
  onVote,
  onKick,
}: {
  players: PlayerView[];
  playing: boolean;
  /** For the host: take a player's seat away. */
  onKick?: (seat: number) => void;
  onAppeal?: () => void;
  onVote?: (seat: number, vote: Vote) => void;
  /** For the host, once the guesses show: overrule the checker. */
  onJudge?: (seat: number, right: boolean) => void;
}) {
  const t = useTranslations("games.bingo.room");
  return (
    <section className={s.section}>
      <div className={s.head}>
        <h2>{t("players")}</h2>
        <span className={s.label}>{players.length}</span>
      </div>
      {players.length === 0 ? (
        <p className={s.note}>{t("noPlayers")}</p>
      ) : (
        <ol className={s.players}>
          {players.map((player, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: seats keep their order
            <li key={i}>
              <span className={s.idx}>{String(i + 1).padStart(2, "0")}</span>
              <span className={s.name}>
                {player.name}
                {player.me && <small>{t("you")}</small>}
                {player.answered && <small>{t("answered")}</small>}
              </span>
              {playing && (
                <span className={s.count}>
                  {player.bingo && <b className={s.won}>{t("bingo")}</b>}
                  {t("markedCount", { count: player.marked })}
                </span>
              )}
              {onKick && !player.me && (
                <span className={s.appeal}>
                  <button
                    type="button"
                    className={s.linkButton}
                    onClick={() => onKick(i)}
                  >
                    {t("kick")}
                  </button>
                </span>
              )}
              {player.right !== null && (
                <span className={s.verdict} data-right={player.right}>
                  <span>{player.answer ?? t("noGuess")}</span>
                  {onJudge ? (
                    <button
                      type="button"
                      className={s.linkButton}
                      onClick={() => onJudge(i, !player.right)}
                    >
                      {t(player.right ? "right" : "wrong")}
                    </button>
                  ) : (
                    <b>{t(player.right ? "right" : "wrong")}</b>
                  )}
                </span>
              )}
              {player.appeal ? (
                <span className={s.appeal}>
                  <span>
                    {t(`appeal.${player.appeal.state}`, {
                      cast: player.appeal.cast,
                      of: player.appeal.of,
                    })}
                  </span>
                  {player.appeal.state === "open" && !player.me && onVote && (
                    <span className={s.chips}>
                      {VOTES.map((vote) => (
                        <button
                          key={vote}
                          type="button"
                          className={s.chip}
                          data-on={player.appeal?.mine === vote || undefined}
                          onClick={() => onVote(i, vote)}
                        >
                          {t(`appeal.${vote}`)}
                        </button>
                      ))}
                    </span>
                  )}
                </span>
              ) : (
                player.me &&
                player.right === false &&
                player.answer !== null &&
                onAppeal && (
                  <span className={s.appeal}>
                    <button
                      type="button"
                      className={s.linkButton}
                      onClick={onAppeal}
                    >
                      {t("appeal.ask")}
                    </button>
                  </span>
                )
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** What each colour asks for, with the one that is up picked out. */
function Key({ active }: { active: Color | null }) {
  const t = useTranslations("games.bingo.categories");
  return (
    <ul className={s.key}>
      {COLORS.map((color) => (
        <li
          key={color}
          data-color={color}
          data-on={color === active || undefined}
        >
          {t(CATEGORY[color])}
        </li>
      ))}
    </ul>
  );
}

/** The lists the songs come from. The host switches them; the rest read. */
function Genres({
  all,
  chosen,
  onChange,
}: {
  all: Genre[];
  chosen: string[];
  onChange?: (genres: string[]) => void;
}) {
  const t = useTranslations("games.bingo");
  return (
    <div className={s.field}>
      <span className={s.label}>{t("room.genres")}</span>
      <div className={s.chips}>
        {all
          .filter((genre) => onChange || chosen.includes(genre.id))
          .map(({ id, name }) => {
            const on = chosen.includes(id);
            return onChange ? (
              <button
                key={id}
                type="button"
                className={s.chip}
                data-on={on || undefined}
                aria-pressed={on}
                // The last list stays: a room plays from at least one.
                disabled={on && chosen.length === 1}
                onClick={() =>
                  onChange(
                    on ? chosen.filter((g) => g !== id) : [...chosen, id],
                  )
                }
              >
                {name}
              </button>
            ) : (
              <span key={id} className={s.chip} data-on>
                {name}
              </span>
            );
          })}
      </div>
    </div>
  );
}

export function BingoRoom({ locale, code }: { locale: string; code: string }) {
  const t = useTranslations("games.bingo");
  const {
    room,
    loading,
    notFound,
    error,
    busy,
    join,
    start,
    spin,
    reveal,
    setGenres,
    answer,
    judge,
    toLobby,
    kick,
    close,
    hurry,
    appeal,
    vote,
    mark,
  } = useRoom(code);
  const player = usePlayer(code);
  const [name, setName] = useState("");
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  // The spin whose turn of the dial is over.
  const [rested, setRested] = useState<number | null>(null);

  useEffect(() => setName(loadPlayerName()), []);

  const copy = async () => {
    await navigator.clipboard.writeText(window.location.href).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const problem = error && <p className={s.error}>{t(`errors.${error}`)}</p>;
  const home = (
    <Link href={`/${locale}/games/bingo`} className={s.btnQuiet}>
      {t("room.backHome")}
    </Link>
  );

  if (loading)
    return (
      <div className={s.game}>
        <p className={s.note}>{t("room.loading")}</p>
      </div>
    );

  if (notFound || !room)
    return (
      <div className={s.game}>
        {notFound ? (
          <p className={s.note}>{t("room.notFound", { code })}</p>
        ) : (
          problem
        )}
        {home}
      </div>
    );

  if (!room.players.some((p) => p.me))
    return (
      <form
        className={s.game}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void join(name);
        }}
      >
        <label className={s.field}>
          <span className={s.label}>{t("home.nameLabel")}</span>
          <input
            className={s.input}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("home.namePlaceholder")}
            maxLength={NAME_MAX}
            autoComplete="nickname"
          />
        </label>
        {problem}
        <button type="submit" className={s.btn} disabled={busy || !name.trim()}>
          {t("room.join")}
        </button>
      </form>
    );

  if (room.phase === "lobby")
    return (
      <div className={s.game}>
        <div className={s.field}>
          <div className={s.head}>
            <span className={s.label}>{t("room.roomCode")}</span>
            <button type="button" className={s.linkButton} onClick={copy}>
              <span className={s.note}>
                {copied ? t("room.copied") : t("room.copyLink")}
              </span>
            </button>
          </div>
          <p className={s.code}>
            {[...room.code].map((letter, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: four fixed letters
              <span key={i}>{letter}</span>
            ))}
          </p>
        </div>
        <Players
          players={room.players}
          playing={false}
          onKick={room.host ? kick : undefined}
        />
        <Genres
          all={room.genreList}
          chosen={room.genres}
          onChange={room.host ? setGenres : undefined}
        />
        {problem}
        {room.host ? (
          <>
            <button
              type="button"
              className={s.btn}
              onClick={start}
              disabled={busy}
            >
              {t("room.start")}
            </button>
            <p className={s.note}>
              <button type="button" className={s.linkButton} onClick={close}>
                {t("room.close")}
              </button>
            </p>
          </>
        ) : (
          <p className={s.note}>{t("room.waitingForHost")}</p>
        )}
      </div>
    );

  const turning = room.spin !== null && rested !== room.spin.n;
  const active = room.spin && !turning ? room.spin.color : null;
  const me = room.players.find((p) => p.me);
  const shown = room.song === "hidden" ? null : room.song;

  return (
    <div className={s.game} data-playing>
      <div className={s.bar}>
        <span className={s.label}>
          {t("room.roomCode")}
          <b>{room.code}</b>
        </span>
        <button type="button" className={s.linkButton} onClick={copy}>
          <span className={s.note}>
            {copied ? t("room.copied") : t("room.copyLink")}
          </span>
        </button>
      </div>
      {problem}

      <div className={s.side}>
        <Wheel spin={room.spin} onRest={setRested} />
        <div className={s.readout} data-color={active ?? undefined}>
          <span className={s.label}>
            {active
              ? t("room.guess")
              : turning
                ? t("room.turning")
                : t("room.beforeSpin")}
          </span>
          {active && (
            <strong aria-live="polite">
              {t(`categories.${CATEGORY[active]}`)}
            </strong>
          )}
        </div>
        {active && room.song === "hidden" && (
          <div className={s.field}>
            {room.revealIn !== null && <Countdown ms={room.revealIn} />}
            {room.me && (
              <Guess
                key={room.spin?.n}
                color={active}
                mine={room.me.answer}
                endsIn={room.revealIn}
                onAnswer={answer}
              />
            )}
            {room.me?.answer && room.revealIn === null && (
              <button
                type="button"
                className={s.btnQuiet}
                onClick={hurry}
                disabled={busy}
              >
                {t("room.hurry")}
              </button>
            )}
            <p className={s.note}>
              {room.me?.answer
                ? t("room.locked", { answer: room.me.answer })
                : t("room.listening")}
            </p>
          </div>
        )}
        {active && room.song && room.song !== "hidden" && (
          <p className={s.answer} aria-live="polite">
            <strong>{room.song.title}</strong>
            <span className={s.note}>
              {room.song.artist} · <b>{room.song.year}</b>
            </span>
          </p>
        )}
        {room.host &&
          (asking ? (
            <div className={s.field}>
              <p className={s.note}>{t("room.newRoundConfirm")}</p>
              <button
                type="button"
                className={s.btn}
                onClick={() => {
                  setAsking(false);
                  void toLobby(true);
                }}
              >
                {t("room.samePlayers")}
              </button>
              <button
                type="button"
                className={s.btnQuiet}
                onClick={() => {
                  setAsking(false);
                  void toLobby(false);
                }}
              >
                {t("room.newPlayers")}
              </button>
              <button
                type="button"
                className={s.btnQuiet}
                onClick={() => setAsking(false)}
              >
                {t("room.cancel")}
              </button>
              <p className={s.note}>
                <button type="button" className={s.linkButton} onClick={close}>
                  {t("room.close")}
                </button>
              </p>
            </div>
          ) : (
            <div className={s.actions}>
              {room.song === "hidden" ? (
                <button
                  type="button"
                  className={s.btn}
                  onClick={reveal}
                  disabled={busy || turning || room.revealIn !== null}
                >
                  {t("room.reveal")}
                </button>
              ) : (
                <button
                  type="button"
                  className={s.btn}
                  onClick={() => {
                    player.wake();
                    void spin(player.device);
                  }}
                  disabled={busy || turning}
                >
                  {t("room.spin")}
                </button>
              )}
              <button
                type="button"
                className={s.btnQuiet}
                onClick={() => setAsking(true)}
              >
                {t("room.newRound")}
              </button>
            </div>
          ))}
        <Key active={active} />
      </div>

      <div className={s.main}>
        {room.me && (
          <div className={s.field}>
            {me?.bingo && <p className={s.bingo}>{t("room.bingo")}</p>}
            <BingoCard
              card={room.me.card}
              marks={room.me.marks}
              active={active}
              canMark={room.me.canMark}
              onMark={mark}
            />
            <p className={s.note}>
              {!active
                ? t("room.cardWait")
                : room.song === "hidden"
                  ? t("room.cardListen")
                  : me?.appeal?.state === "open"
                    ? t("room.cardAppeal")
                    : me?.right === false
                      ? t("room.cardWrong")
                      : room.me.canMark
                        ? t("room.cardCanMark")
                        : t("room.cardMarked")}
            </p>
          </div>
        )}
        <Players
          players={room.players}
          playing
          onJudge={room.host ? judge : undefined}
          onAppeal={appeal}
          onVote={vote}
          onKick={room.host ? kick : undefined}
        />
        {room.host && (
          <>
            <div className={s.field}>
              <span className={s.label}>{t("room.music")}</span>
              {player.state === "off" ? (
                <button
                  type="button"
                  className={s.btnQuiet}
                  onClick={player.connect}
                >
                  {t("room.connect")}
                </button>
              ) : player.state === "ready" ? (
                <p className={s.note}>{t("room.playerReady")}</p>
              ) : (
                <p className={player.state === "error" ? s.error : s.note}>
                  {t(`room.player.${player.state}`)}
                </p>
              )}
            </div>
            <Genres
              all={room.genreList}
              chosen={room.genres}
              onChange={setGenres}
            />
          </>
        )}
      </div>
      {shown ? (
        <PlayerBar
          player={player}
          title={shown.title}
          artist={shown.artist}
          cover={player.now?.cover}
        />
      ) : (
        <PlayerBar player={player} title={t("player.secret")} />
      )}
    </div>
  );
}
