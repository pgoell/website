"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { encode } from "uqr";
import { toBingo } from "@/lib/bingo/card";
import { normalizeCode } from "@/lib/bingo/client";
import {
  CATEGORY,
  CODE_LENGTH,
  type PlayerView,
  type TvView,
} from "@/lib/bingo/types";
import b from "./bingo.module.css";
import { Countdown } from "./guess";
import { fanfare, OneAway, Party, useParty } from "./party";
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

/** One player: the card, how far it is, and what they said to this song. */
function Tile({
  player,
  card,
  leads,
}: {
  player: PlayerView;
  card: TvView["cards"][number];
  leads: boolean;
}) {
  const t = useTranslations("games.bingo.tv");
  const game = useTranslations("games.bingo");
  const left = card ? toBingo(card.marks) : null;
  return (
    <li
      className={s.tile}
      data-won={player.won || undefined}
      data-lead={leads || undefined}
    >
      <span className={s.mini} aria-hidden="true">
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
        <strong>{player.name}</strong>
        <span>
          {left === 0
            ? t("bingo")
            : left !== null && t("toGo", { count: left })}
        </span>
        <small>
          {t("points", { count: player.points })}
          {player.wins > 0 && ` · ${t("wins", { count: player.wins })}`}
          {player.joker &&
            ` · ${game("room.jokerPlayed", { category: game(`categories.${CATEGORY[player.joker]}`) })}`}
        </small>
      </span>
      {player.answered && <em data-state="in">{t("in")}</em>}
      {player.answer !== null && (
        <em
          data-state={
            player.right === null ? "in" : player.right ? "right" : "wrong"
          }
        >
          {player.answer}
          {player.closest && ` · ${game("room.closest")}`}
        </em>
      )}
    </li>
  );
}

/** How big the tiles are, so that all fit under a winner's banner too. */
const sizeFor = (players: number) =>
  players <= 4 ? "l" : players <= 8 ? "m" : players <= 12 ? "s" : "xs";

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
  const { room: latest, loading, notFound } = useRoom(code, true);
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

  const { round, cards, heard } = room.tv;
  const winners = room.players.filter((p) => p.won);
  // Whoever is nearest to a bingo first; seats keep their order in a tie.
  const seats = room.players
    .map((player, i) => {
      const card = cards[i] ?? null;
      return { player, card, i, left: card ? toBingo(card.marks) : 9 };
    })
    .sort(
      (x, y) =>
        Number(y.player.won) - Number(x.player.won) ||
        x.left - y.left ||
        y.player.marked - x.player.marked ||
        x.i - y.i,
    );
  const best = seats[0]?.left ?? 9;

  if (room.phase === "lobby")
    return (
      <Screen>
        <div className={s.lobby}>
          <div className={s.join}>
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
          </div>
          <div className={s.seats}>
            <h2>
              {winners.length > 0
                ? t("tv.wonRound", { names: names(winners), round })
                : t("room.players")}
            </h2>
            <ul>
              {[...room.players]
                .sort((x, y) => y.wins - x.wins || y.points - x.points)
                .map((player, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: names can repeat
                  <li key={i}>
                    <strong>{player.name}</strong>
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

  return (
    <Screen>
      {party && <Party room={room} onClose={endParty} />}
      <header className={s.top}>
        <h1>{t("title")}</h1>
        <span>{t("tv.round", { round })}</span>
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
        </div>
        <div className={s.now} aria-live="polite">
          {active && shown ? (
            <>
              <span>
                {t(`categories.${CATEGORY[active]}`)} · {shown.year}
              </span>
              <strong>{shown.title}</strong>
              <span>{shown.artist}</span>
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
              {active &&
                room.song === "hidden" &&
                stage === "done" &&
                waiting > 0 && (
                  <span>{t("tv.waiting", { count: waiting })}</span>
                )}
            </>
          )}
        </div>
      </section>

      <section className={s.board}>
        {winners.length > 0 && (
          <p className={s.winner}>
            <b>{t("tv.bingo")}</b>{" "}
            {t("tv.wonRound", { names: names(winners), round })}
          </p>
        )}
        <div className={s.near}>
          <OneAway players={room.players} />
        </div>
        <ol className={s.tiles} data-size={sizeFor(seats.length)}>
          {seats.map(({ player, card, i, left }) => (
            <Tile
              key={i}
              player={player}
              card={card}
              leads={left === best && left < 5}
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
