"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { encode } from "uqr";
import { sidesOf, toBingo } from "@/lib/bingo/card";
import { normalizeCode } from "@/lib/bingo/client";
import {
  CATEGORY,
  CODE_LENGTH,
  type Pattern,
  type PlayerView,
  type TvView,
} from "@/lib/bingo/types";
import b from "./bingo.module.css";
import { Countdown } from "./guess";
import { HintLine } from "./hint-line";
import { fanfare, OneAway, Party, useParty, useSideNames } from "./party";
import { PickList } from "./pick-list";
import { Floats } from "./reactions";
import { Summary } from "./summary";
import { Timeline } from "./timeline";
import s from "./tv.module.css";
import { useAwake } from "./use-awake";
import { useRoom } from "./use-room";
import { useStage } from "./use-stage";
import { Wheel } from "./wheel";

/** The frame around every screen of the television, with a way to fill it. */
function Screen({ children }: { children: React.ReactNode }) {
  const t = useTranslations("games.bingo.tv");
  const box = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(true);
  useEffect(() => {
    const look = () =>
      setFull(!document.fullscreenEnabled || !!document.fullscreenElement);
    look();
    document.addEventListener("fullscreenchange", look);
    return () => document.removeEventListener("fullscreenchange", look);
  }, []);
  return (
    <div ref={box} className={`${b.game} ${s.tv}`}>
      {children}
      {!full && (
        <button
          type="button"
          className={s.full}
          onClick={() => void box.current?.requestFullscreen().catch(() => {})}
        >
          {t("fullScreen")}
        </button>
      )}
    </div>
  );
}

/** Asks for the room, with letters a remote control can type. */
export function BingoTvCode({ locale }: { locale: string }) {
  const t = useTranslations("games.bingo");
  const router = useRouter();
  const [code, setCode] = useState("");
  return (
    <Screen>
      <form
        className={s.ask}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (code.length === CODE_LENGTH)
            router.push(`/${locale}/games/bingo/${code}/tv`);
        }}
      >
        <h1>{t("title")}</h1>
        <label>
          <span>{t("tv.whichRoom")}</span>
          <input
            value={code}
            onChange={(e) => {
              const next = normalizeCode(e.target.value);
              setCode(next);
              if (next.length === CODE_LENGTH)
                router.push(`/${locale}/games/bingo/${next}/tv`);
            }}
            placeholder="····"
            autoComplete="off"
            // biome-ignore lint/a11y/noAutofocus: the one thing on this screen
            autoFocus
          />
        </label>
      </form>
    </Screen>
  );
}

/** What a player says to this song: that a guess is in, then the guess. */
function Said({ player, name }: { player: PlayerView; name?: string }) {
  const t = useTranslations("games.bingo");
  if (!player.answered && player.answer === null) return null;
  return (
    <em
      data-state={
        player.right === null ? "in" : player.right ? "right" : "wrong"
      }
    >
      {name && `${name}: `}
      {player.answered ? t("tv.in") : player.answer}
      {player.closest && ` · ${t("room.closest")}`}
    </em>
  );
}

/** A player or a team: the card, how far it is, and what they said. */
function Tile({
  players,
  card,
  pattern,
  leads,
}: {
  players: PlayerView[];
  card: TvView["cards"][number];
  pattern: Pattern;
  leads: boolean;
}) {
  const t = useTranslations("games.bingo.tv");
  const game = useTranslations("games.bingo");
  const names = useSideNames();
  const first = players[0] as PlayerView;
  const team = first.team !== null;
  const left = card ? toBingo(card.marks, pattern) : null;
  return (
    <li
      className={s.tile}
      data-won={first.won || undefined}
      data-lead={leads || undefined}
    >
      <span
        className={s.mini}
        style={
          { "--size": Math.sqrt(card?.card.length ?? 1) } as React.CSSProperties
        }
        aria-hidden="true"
      >
        {card?.card.map((color, i) => (
          <i
            // biome-ignore lint/suspicious/noArrayIndexKey: the squares never move
            key={i}
            data-color={color}
            data-on={card.marks[i] || undefined}
          />
        ))}
      </span>
      <span className={s.who}>
        <strong>{names(players)}</strong>
        <span>
          {left === 0
            ? t("bingo")
            : left !== null && t("toGo", { count: left })}
        </span>
        <small>
          {t("points", {
            count: players.reduce((sum, p) => sum + p.points, 0),
          })}
          {first.wins > 0 && ` · ${t("wins", { count: first.wins })}`}
          {players.map(
            ({ joker }) =>
              joker &&
              ` · ${game("room.jokerPlayed", { category: game(`categories.${CATEGORY[joker]}`) })}`,
          )}
        </small>
        {team && (
          <span className={s.mates}>
            {players.map((player, i) =>
              player.answered || player.answer !== null ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: names can repeat
                <Said key={i} player={player} name={player.name} />
              ) : (
                // biome-ignore lint/suspicious/noArrayIndexKey: names can repeat
                <em key={i}>{player.name}</em>
              ),
            )}
          </span>
        )}
      </span>
      {!team && <Said player={first} />}
    </li>
  );
}

/** How big the tiles are, so that all fit under a winner's banner too. */
const sizeFor = (tiles: number) =>
  tiles <= 4 ? "l" : tiles <= 8 ? "m" : tiles <= 12 ? "s" : "xs";

/** The way into the room, for a phone's camera. */
function JoinQr({ link }: { link: string }) {
  const t = useTranslations("games.bingo.tv");
  // The empty edge of four squares is part of the code: scanners need it.
  const { data, size } = useMemo(() => encode(link, { border: 4 }), [link]);
  const path = data
    .flatMap((row, y) =>
      row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : "")),
    )
    .join("");
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className={s.qr}
      shapeRendering="crispEdges"
      role="img"
      aria-label={t("scan")}
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#050606" />
    </svg>
  );
}

const names = (players: PlayerView[]) => players.map((p) => p.name).join(", ");

export function BingoTv({ locale, code }: { locale: string; code: string }) {
  const t = useTranslations("games.bingo");
  const { room: latest, floats, loading, notFound } = useRoom(code, true);
  const sides = useSideNames();
  const { room, stage } = useStage(latest);
  const [party, endParty] = useParty(room);
  useEffect(() => {
    if (party) void fanfare();
  }, [party]);
  const [rested, setRested] = useState<number | null>(null);
  const [origin, setOrigin] = useState("");
  useAwake();
  useEffect(() => setOrigin(window.location.origin), []);
  const address =
    origin && `${origin.replace(/^https?:\/\//, "")}/${locale}/games/bingo`;

  if (loading) return <Screen>{null}</Screen>;
  if (notFound || !room?.tv)
    return (
      <Screen>
        <p className={s.message}>{t("room.notFound", { code })}</p>
      </Screen>
    );

  const { round, heard, rules } = room;
  const { cards } = room.tv;
  const winners = room.players.filter((p) => p.won);
  // Whoever is nearest to a bingo first; seats keep their order in a tie.
  const tiles = sidesOf(room.players)
    .map(({ seats }) => {
      const players = seats.map((seat) => room.players[seat] as PlayerView);
      const i = seats[0] as number;
      const card = cards[i] ?? null;
      const left = card ? toBingo(card.marks, rules.pattern) : 99;
      const { won, marked } = players[0] as PlayerView;
      return { players, card, i, left, won, marked };
    })
    .sort(
      (x, y) =>
        Number(y.won) - Number(x.won) ||
        x.left - y.left ||
        y.marked - x.marked ||
        x.i - y.i,
    );
  const best = tiles[0]?.left ?? 0;

  if (room.phase === "lobby")
    return (
      <Screen>
        <Floats floats={floats} />
        <div className={s.lobby}>
          <div className={s.join} data-after={heard.length > 0 || undefined}>
            <h1>{t("title")}</h1>
            <div className={s.scan}>
              {address && (
                <JoinQr link={`${origin}/${locale}/games/bingo/${room.code}`} />
              )}
              <p>{t("tv.scan")}</p>
            </div>
            <p>
              {t("tv.orType", { address })}{" "}
              <b className={s.code}>{room.code}</b>
            </p>
            <Summary room={room} tv />
          </div>
          <div className={s.seats}>
            <h2>{t("room.players")}</h2>
            <ul>
              {[...room.players]
                .sort((x, y) => y.wins - x.wins || y.points - x.points)
                .map((player, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: names can repeat
                  <li key={i}>
                    <strong>{player.name}</strong>
                    {player.team !== null && (
                      <span>{t("room.team", { n: player.team + 1 })}</span>
                    )}
                    {round > 0 && (
                      <span>
                        {t("tv.wins", { count: player.wins })} ·{" "}
                        {t("tv.points", { count: player.points })}
                      </span>
                    )}
                  </li>
                ))}
            </ul>
            {room.players.length === 0 && <p>{t("room.noPlayers")}</p>}
          </div>
        </div>
      </Screen>
    );

  const turning = room.spin !== null && rested !== room.spin.n;
  const active = room.spin && !turning ? room.spin.color : null;
  const shown = room.song === "hidden" ? null : room.song;
  const waiting = room.players.filter((p) => !p.answered).length;
  const appeals = room.players.flatMap((p, seat) =>
    p.appeal?.state === "open" ? [{ p, seat, appeal: p.appeal }] : [],
  );

  return (
    <Screen>
      <Floats floats={floats} />
      {party && <Party room={room} onClose={endParty} />}
      <header className={s.top}>
        <h1>{t("title")}</h1>
        <span>
          {t("tv.round", { round })}
          {room.playlist && ` · ${room.playlist.name}`}
          {rules.pattern !== "line" &&
            ` · ${t("room.goal", { pattern: t(`room.rules.pattern.${rules.pattern}`) })}`}
        </span>
        <span>
          {address} <b>{room.code}</b>
        </span>
      </header>

      <section className={s.stage} data-color={active ?? undefined}>
        <div className={s.dial}>
          <Wheel spin={room.spin} onRest={setRested} />
          {active && room.revealIn !== null && (
            <div className={s.count}>
              <Countdown ms={room.revealIn} />
            </div>
          )}
          {active && shown && room.cover && (
            <span
              className={s.cover}
              style={{ backgroundImage: `url("${room.cover}")` }}
              aria-hidden="true"
            />
          )}
        </div>
        <div className={s.now} aria-live="polite">
          {active && shown ? (
            <>
              <span>
                {t(`categories.${CATEGORY[active]}`)} · {shown.year}
                {room.spotifyYear && ` · ${t("room.playlist.spotifyYear")}`}
              </span>
              <strong>{shown.title}</strong>
              <span>{shown.artist}</span>
              <PickList room={room} />
            </>
          ) : (
            <>
              <span>
                {active
                  ? t(stage === "guesses" ? "room.guessesIn" : "room.guess")
                  : turning
                    ? t("room.turning")
                    : t("room.beforeSpin")}
              </span>
              {active && (
                <strong className={s.category}>
                  {t(`categories.${CATEGORY[active]}`)}
                </strong>
              )}
              {active && room.double && (
                <span className={`${b.double} ${s.double}`}>
                  {t("room.double")}
                </span>
              )}
              {active && stage === "done" && room.song === "hidden" && (
                <HintLine hint={room.hint} />
              )}
              {active &&
                room.song === "hidden" &&
                stage === "done" &&
                waiting > 0 && (
                  <span>{t("tv.waiting", { count: waiting })}</span>
                )}
            </>
          )}
        </div>
        {active && (shown || stage === "guesses") && (
          <Timeline room={room} year={shown?.year ?? null} />
        )}
      </section>

      <section className={s.board}>
        {winners.length > 0 && (
          <p className={s.winner}>
            <b>{t("tv.bingo")}</b>{" "}
            {t("tv.wonRound", { names: sides(winners), round })}
          </p>
        )}
        <div className={s.near}>
          <OneAway players={room.players} />
        </div>
        {appeals.length > 0 && (
          <ul className={s.appeals} aria-live="polite">
            {appeals.map(({ p, seat, appeal }) => (
              <li key={seat}>
                {t("tv.appeal", {
                  name: p.name,
                  guess: p.answer ?? t("room.noGuess"),
                  cast: appeal.cast,
                  of: appeal.of,
                })}
              </li>
            ))}
          </ul>
        )}
        <ol className={s.tiles} data-size={sizeFor(tiles.length)}>
          {tiles.map(({ players, card, i, left, marked }) => (
            <Tile
              key={i}
              players={players}
              card={card}
              pattern={rules.pattern}
              leads={left === best && marked > 0}
            />
          ))}
        </ol>
      </section>

      <footer className={s.heard}>
        {heard.slice(0, 4).map((h, i) => (
          <p // biome-ignore lint/suspicious/noArrayIndexKey: counted from the first
            key={heard.length - i}
            data-color={h.color}
          >
            <strong>
              {h.song
                ? `${h.song.artist} – ${h.song.title}`
                : t(`categories.${CATEGORY[h.color]}`)}
            </strong>
            <span>
              {h.right.length > 0
                ? names(h.right.flatMap((seat) => room.players[seat] ?? []))
                : t("tv.nobody")}
            </span>
          </p>
        ))}
      </footer>
    </Screen>
  );
}
