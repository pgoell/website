"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import s from "./bingo.module.css";
import type { usePlayer } from "./use-player";

const clock = (ms: number) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/**
 * The player at the foot of the screen, there while this tab has a song. It
 * shows only the words it is given, so a game can keep the song a secret.
 */
export function PlayerBar({
  player,
  title,
  artist,
  cover,
}: {
  player: ReturnType<typeof usePlayer>;
  title: string;
  artist?: string;
  cover?: string;
}) {
  const t = useTranslations("games.bingo.player");
  const { now, toggle, seek } = player;
  const [at, setAt] = useState(0);

  // Spotify tells the position only when something changes; count on from it.
  useEffect(() => {
    if (!now) return;
    const since = performance.now();
    setAt(now.position);
    if (now.paused) return;
    const timer = setInterval(
      () =>
        setAt(Math.min(now.duration, now.position + performance.now() - since)),
      250,
    );
    return () => clearInterval(timer);
  }, [now]);

  if (!now) return null;
  return (
    <section className={s.player} aria-label={t("label")}>
      <span
        className={s.playerCover}
        style={cover ? { backgroundImage: `url("${cover}")` } : undefined}
        aria-hidden="true"
      >
        {!cover && "?"}
      </span>
      <p className={s.playerSong}>
        <strong>{title}</strong>
        <span>
          {artist && `${artist} · `}
          {clock(at)} / {clock(now.duration)}
        </span>
      </p>
      <button
        type="button"
        className={s.playerButton}
        onClick={toggle}
        aria-label={now.paused ? t("play") : t("pause")}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d={now.paused ? "M7 4v16l13-8z" : "M6 4h4v16H6zM14 4h4v16h-4z"}
          />
        </svg>
      </button>
      <input
        type="range"
        className={s.playerSeek}
        min={0}
        max={now.duration}
        step={1000}
        value={at}
        aria-label={t("position")}
        aria-valuetext={clock(at)}
        style={
          { "--done": `${(at / now.duration) * 100}%` } as React.CSSProperties
        }
        onChange={(e) => {
          setAt(Number(e.target.value));
          seek(Number(e.target.value));
        }}
      />
    </section>
  );
}
