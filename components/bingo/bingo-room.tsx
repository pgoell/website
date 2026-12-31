"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { gotIt } from "@/lib/bingo/card";
import { loadPlayerName } from "@/lib/bingo/client";
import { CATEGORY, COLORS, type Color, NAME_MAX } from "@/lib/bingo/types";
import { Appeals } from "./appeals";
import s from "./bingo.module.css";
import { BingoCard } from "./bingo-card";
import { Countdown, Guess } from "./guess";
import { HintLine } from "./hint-line";
import { Joker } from "./joker";
import { OneAway, Party, useParty, useSideNames } from "./party";
import { PickList } from "./pick-list";
import { PlayerBar } from "./player-bar";
import { Players } from "./players";
import { Floats, ReactionBar } from "./reactions";
import { RoomRules } from "./room-rules";
import { RoomSongs } from "./room-songs";
import { Summary } from "./summary";
import { Teams } from "./teams";
import { Timeline } from "./timeline";
import { useAwake } from "./use-awake";
import { useBuzz } from "./use-buzz";
import { usePlayer } from "./use-player";
import { useRoom } from "./use-room";
import { useStage } from "./use-stage";
import { Wheel } from "./wheel";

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

export function BingoRoom({ locale, code }: { locale: string; code: string }) {
  const t = useTranslations("games.bingo");
  const {
    room: latest,
    floats,
    react,
    joinTeam,
    pick,
    loading,
    notFound,
    error,
    busy,
    join,
    start,
    spin,
    play,
    forget,
    setRules,
    joker,
    reveal,
    setGenres,
    setDecades,
    setPlaylist,
    clearPlaylist,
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
  const { room, stage } = useStage(latest);
  const [party, endParty] = useParty(room);
  const names = useSideNames();
  const player = usePlayer(code);
  const [name, setName] = useState("");
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  // The spin whose turn of the dial is over.
  const [rested, setRested] = useState<number | null>(null);

  useAwake();
  useBuzz(room, party);
  useEffect(() => setName(loadPlayerName()), []);

  const n = room?.spin?.n ?? null;
  const turning = n !== null && rested !== n;
  const listening = stage === "done" && room?.song === "hidden";
  // What the phone shows. A wide screen has room for all of it.
  const moment =
    n === null
      ? "wait"
      : turning
        ? "turn"
        : listening
          ? "listen"
          : stage === "done"
            ? "mark"
            : "reveal";

  // This tab spun after spin `after`: when the dial rests, the song starts.
  const spun = useRef<{ after: number | null } | null>(null);
  const { device, limit, resume } = player;
  const due = listening && !turning && device;
  useEffect(() => {
    if (!due || !spun.current || spun.current.after === n) return;
    spun.current = null;
    void play(due);
  }, [due, n, play]);

  // A clip stops by itself; with the answer the song comes back.
  const secret = room?.song === "hidden";
  const told = Boolean(room?.song) && !secret;
  const clip = room?.rules.clip ?? 0;
  const clipped = useRef(false);
  useEffect(() => {
    if (secret && clip > 0) {
      clipped.current = true;
      limit(clip * 1000);
      return;
    }
    limit(null);
    if (clipped.current && told) resume();
    clipped.current = false;
  }, [secret, told, clip, limit, resume]);

  // On a phone each moment starts at the top, past the page's own header.
  const phase = room?.phase;
  const top = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: on every moment
  useEffect(() => {
    if (window.matchMedia("(max-width: 899px)").matches)
      top.current?.scrollIntoView();
  }, [moment, phase]);

  const asked =
    room?.players.some(
      (p) => !p.me && p.appeal?.state === "open" && p.appeal.mine === null,
    ) ?? false;
  useEffect(() => {
    if (asked && window.matchMedia("(max-width: 899px)").matches)
      top.current?.scrollIntoView();
  }, [asked]);

  const copy = async () => {
    await navigator.clipboard.writeText(window.location.href).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const problem = error && <p className={s.error}>{t(`errors.${error}`)}</p>;
  const tv = (
    <a
      href={`/${locale}/games/bingo/${code}/tv`}
      target="_blank"
      rel="noopener"
    >
      {t("tv.link")}
    </a>
  );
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
        <Floats floats={floats} />
        <Summary room={room} />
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
          squares={null}
          onKick={room.host ? kick : undefined}
        />
        <Teams room={room} onJoin={joinTeam} />
        <ReactionBar onReact={react} />
        <RoomSongs
          room={room}
          setGenres={setGenres}
          setDecades={setDecades}
          setPlaylist={setPlaylist}
          clearPlaylist={clearPlaylist}
          forget={forget}
        />
        <RoomRules room={room} setRules={setRules} />
        {problem}
        {room.host ? (
          <>
            <button
              type="button"
              className={s.btn}
              onClick={start}
              disabled={busy || room.songs === 0}
            >
              {t("room.start")}
            </button>
            <p className={s.note}>
              {tv} ·{" "}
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

  // The colour this player guesses, which a joker changes.
  const active =
    room.spin && !turning ? (room.me?.color ?? room.spin.color) : null;
  const me = room.players.find((p) => p.me);
  const shown = room.song === "hidden" ? null : room.song;
  const got = gotIt(room.players);
  const squares = room.rules.size ** 2;
  const choosing = room.players.filter((p) => p.mark === "pending");
  const appealing = room.players.filter((p) => p.appeal?.state === "open");
  const waiting = choosing.length > 0 || appealing.length > 0;
  const status =
    room.host && active && shown && stage === "done"
      ? waiting
        ? [
            choosing.length > 0 &&
              t("room.markStatus.choosing", { names: names(choosing) }),
            appealing.length > 0 &&
              t("room.markStatus.appeal", {
                names: appealing.map((p) => p.name).join(", "),
              }),
          ]
            .filter(Boolean)
            .join(" · ")
        : room.players.some((p) => p.mark === "done")
          ? t("room.markStatus.ready")
          : null
      : null;

  return (
    <div className={s.game} data-playing data-moment={moment} ref={top}>
      <Floats floats={floats} />
      {party && <Party room={room} onClose={endParty} />}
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
      <Appeals players={room.players} onVote={vote} />
      <OneAway players={room.players} />

      <div className={s.side}>
        <div className={s.wheel}>
          <Wheel spin={room.spin} onRest={setRested} />
        </div>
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
          {active && listening && room.revealIn !== null && (
            <Countdown ms={room.revealIn} />
          )}
          {active && room.double && (
            <span className={s.double}>{t("room.double")}</span>
          )}
        </div>
        {active && listening && <HintLine hint={room.hint} />}
        {active && stage === "guesses" && (
          <p className={s.note} aria-live="polite">
            {t("room.guessesIn")}
          </p>
        )}
        {active && listening && (
          <div className={s.field}>
            {room.me && (
              <Guess
                key={`${room.spin?.n} ${active}`}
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
              {me?.joker && ` ${t("room.joker.mine")}`}
              {room.host && device && (
                <>
                  {" "}
                  <button
                    type="button"
                    className={s.linkButton}
                    onClick={() => {
                      player.wake();
                      void play(device);
                    }}
                  >
                    {t("room.hearAgain")}
                  </button>
                </>
              )}
            </p>
          </div>
        )}
        {active && room.me?.joker && room.spin && (
          <Joker key={room.spin.n} color={room.spin.color} onPlay={joker} />
        )}
        {active && shown && (
          <div className={s.answer} aria-live="polite">
            {room.cover && (
              <span
                className={s.cover}
                style={{ backgroundImage: `url("${room.cover}")` }}
                aria-hidden="true"
              />
            )}
            <strong>{shown.title}</strong>
            <span className={s.note}>
              {shown.artist} · <b>{shown.year}</b>
            </span>
            {room.spotifyYear && (
              <span className={s.note}>{t("room.playlist.spotifyYear")}</span>
            )}
          </div>
        )}
        {active && (shown || stage === "guesses") && (
          <Timeline room={room} year={shown?.year ?? null} />
        )}
        {room.pick && !turning && <PickList room={room} onPick={pick} />}
        {room.host &&
          (asking ? (
            <div className={`${s.field} ${s.dock}`}>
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
            <div className={`${s.actions} ${s.dock}`}>
              {status && (
                <p
                  className={s.markStatus}
                  data-wait={waiting || undefined}
                  aria-live="polite"
                >
                  {status}
                </p>
              )}
              {listening || stage !== "done" ? (
                <button
                  type="button"
                  className={s.btn}
                  onClick={reveal}
                  disabled={
                    busy || turning || !listening || room.revealIn !== null
                  }
                >
                  {t("room.reveal")}
                </button>
              ) : (
                <button
                  type="button"
                  className={s.btn}
                  data-wait={(status && waiting) || undefined}
                  onClick={() => {
                    player.wake();
                    // The last song ends here; the dial turns in silence.
                    player.pause();
                    spun.current = device ? { after: n } : null;
                    void spin(device !== null);
                  }}
                  disabled={
                    busy ||
                    turning ||
                    (player.device !== null && room.songs === 0)
                  }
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
          <div className={`${s.field} ${s.mine}`}>
            {me?.bingo && <p className={s.bingo}>{t("room.bingo")}</p>}
            {room.rules.pattern !== "line" && (
              <p className={s.label}>
                {t("room.goal", {
                  pattern: t(`room.rules.pattern.${room.rules.pattern}`),
                })}
              </p>
            )}
            <BingoCard
              // While the dial turns nobody may see what it will say.
              me={turning ? { ...room.me, open: [] } : room.me}
              onMark={mark}
            />
            <p className={s.note}>
              {!active
                ? t("room.cardWait")
                : room.song === "hidden"
                  ? t("room.cardListen")
                  : stage !== "done"
                    ? t("room.guessesIn")
                    : me?.appeal?.state === "open"
                      ? t("room.cardAppeal")
                      : got === false
                        ? t("room.cardWrong")
                        : room.me.open.length > 0
                          ? t(
                              room.double
                                ? "room.cardDouble"
                                : "room.cardCanMark",
                            )
                          : t("room.cardMarked")}
            </p>
          </div>
        )}
        <ReactionBar onReact={react} />
        <Players
          players={room.players}
          squares={squares}
          guesses={stage !== "done"}
          onJudge={room.host ? judge : undefined}
          onAppeal={appeal}
          onKick={room.host ? kick : undefined}
        />
        {room.host && (
          <>
            <p className={s.note}>{tv}</p>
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
            <details className={s.rules}>
              <summary>{t("room.songsAndRules")}</summary>
              <div className={s.setup}>
                <RoomSongs
                  room={room}
                  setGenres={setGenres}
                  setDecades={setDecades}
                  setPlaylist={setPlaylist}
                  clearPlaylist={clearPlaylist}
                  forget={forget}
                />
                <RoomRules room={room} setRules={setRules} />
              </div>
            </details>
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
