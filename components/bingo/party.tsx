"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { sidesOf } from "@/lib/bingo/card";
import {
  CATEGORY,
  COLORS,
  type PlayerView,
  type RoomView,
} from "@/lib/bingo/types";
import s from "./bingo.module.css";

const PARTY_MS = 8000;
const PIECES = 70;

/** True for a while after someone wins the round. */
export function useParty(room: RoomView | null): [boolean, () => void] {
  const [on, setOn] = useState(false);
  const winners = room?.players.filter((p) => p.won).length ?? null;
  const was = useRef<number | null>(null);
  useEffect(() => {
    if (winners === null) return;
    const won = was.current !== null && winners > was.current;
    was.current = winners;
    // A new round has no winners: the last party is over.
    if (winners === 0) setOn(false);
    if (won) setOn(true);
  }, [winners]);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setOn(false), PARTY_MS);
    return () => clearTimeout(timer);
  }, [on]);
  return [on, () => setOn(false)];
}

/** The names of some players, or of their teams where there are any. */
export function useSideNames(): (players: PlayerView[]) => string {
  const t = useTranslations("games.bingo.room");
  return (players) =>
    sidesOf(players)
      .map(({ team, seats }) =>
        team === null
          ? seats.map((seat) => players[seat]?.name)
          : t("team", { n: team + 1 }),
      )
      .join(", ");
}

/** The bingo, across the whole screen. A press ends it early. */
export function Party({
  room,
  onClose,
}: {
  room: RoomView;
  onClose: () => void;
}) {
  const t = useTranslations("games.bingo.room");
  const names = useSideNames();
  const song = room.song === "hidden" ? null : room.song;
  return (
    <button type="button" className={s.party} onClick={onClose}>
      <span className={s.confetti} aria-hidden="true">
        {Array.from({ length: PIECES }, (_, i) => (
          <i
            // biome-ignore lint/suspicious/noArrayIndexKey: they only fall
            key={i}
            data-color={COLORS[i % COLORS.length]}
            style={{
              // Spread without a pattern, and the same on every render.
              left: `${(i * 61.8) % 100}%`,
              animationDelay: `${((i * 37) % 100) / 40}s`,
              animationDuration: `${2.6 + ((i * 53) % 100) / 50}s`,
            }}
          />
        ))}
      </span>
      <span aria-live="assertive" className={s.partyText}>
        <b>{t("bingo")}</b>
        <strong>{names(room.players.filter((p) => p.won))}</strong>
        {song && <span>{t("party.song", { title: song.title })}</span>}
      </span>
    </button>
  );
}

/** Who needs one square more, and of which colour, until the round is won. */
export function OneAway({ players }: { players: PlayerView[] }) {
  const t = useTranslations("games.bingo");
  const names = useSideNames();
  const near = sidesOf(players)
    .map(({ seats }) => seats.map((seat) => players[seat] as PlayerView))
    .filter(([first]) => (first?.needs.length ?? 0) > 0);
  if (near.length === 0 || players.some((p) => p.won)) return null;
  return (
    <ul className={s.near} aria-live="polite">
      {near.map((side, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: names can repeat
        <li key={i}>
          <strong>
            {side.some((p) => p.me)
              ? t("room.oneAway.you")
              : t("room.oneAway.other", { name: names(side) })}
          </strong>
          {side[0]?.needs.map((color) => (
            <span key={color} data-color={color}>
              {t(`short.${CATEGORY[color]}`)}
            </span>
          ))}
        </li>
      ))}
    </ul>
  );
}

/** A short brass call, for the television. Silent until the page had a press. */
export async function fanfare() {
  const audio = new AudioContext();
  await Promise.race([
    audio.resume(),
    new Promise((done) => setTimeout(done, 300)),
  ]);
  if (audio.state !== "running") return void audio.close();
  const out = audio.createGain();
  out.gain.value = 0.16;
  out.connect(audio.destination);
  // Seconds from now, length, and the notes: G G G C, then the chord.
  const score: [number, number, number[]][] = [
    [0, 0.13, [392]],
    [0.16, 0.13, [392]],
    [0.32, 0.13, [392]],
    [0.48, 0.4, [523.25, 659.25]],
    [0.92, 0.2, [392, 493.88]],
    [1.16, 1.3, [523.25, 659.25, 783.99, 1046.5]],
  ];
  const begin = audio.currentTime + 0.05;
  for (const [at, length, notes] of score)
    for (const note of notes) {
      const tone = audio.createOscillator();
      const swell = audio.createGain();
      tone.type = "sawtooth";
      tone.frequency.value = note;
      swell.gain.setValueAtTime(0, begin + at);
      swell.gain.linearRampToValueAtTime(1 / notes.length, begin + at + 0.03);
      swell.gain.linearRampToValueAtTime(0, begin + at + length);
      tone.connect(swell).connect(out);
      tone.start(begin + at);
      tone.stop(begin + at + length);
    }
  setTimeout(() => void audio.close(), 3000);
}
