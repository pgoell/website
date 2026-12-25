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
  const { now, toggle, seek, volume, changeVolume } = player;
  const [tuning, setTuning] = useState(false);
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
      {tuning ? (
        <input
          type="range"
          className={s.playerVolume}
          min={0}
          max={100}
          value={Math.round(volume * 100)}
          aria-label={t("volume")}
          style={{ "--done": `${volume * 100}%` } as React.CSSProperties}
          onChange={(e) => changeVolume(Number(e.target.value) / 100)}
        />
      ) : (
        <p className={s.playerSong}>
          <strong>{title}</strong>
          <span>
            {artist && `${artist} · `}
            {clock(at)} / {clock(now.duration)}
          </span>
        </p>
      )}
      <button
        type="button"
        className={s.playerButton}
        onClick={() => setTuning(!tuning)}
        aria-label={t("volume")}
        aria-expanded={tuning}
        data-on={tuning || undefined}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 9v6h4l5 4V5L7 9z" />
          <path
            className={s.playerWaves}
            d={
              volume === 0
                ? "M16 9l6 6M22 9l-6 6"
                : volume < 0.5
                  ? "M15.5 9a4 4 0 0 1 0 6"
                  : "M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"
            }
          />
        </svg>
      </button>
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
