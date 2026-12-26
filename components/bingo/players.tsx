"use client";

import { useTranslations } from "next-intl";
import { CATEGORY, type PlayerView, VOTES, type Vote } from "@/lib/bingo/types";
import s from "./bingo.module.css";

const verdict = (player: PlayerView) =>
  player.closest ? "closest" : player.right ? "right" : "wrong";

/** Who plays, what they guessed, and the appeals. */
export function Players({
  players,
  playing,
  guesses = false,
  onJudge,
  onAppeal,
  onVote,
  onKick,
}: {
  players: PlayerView[];
  playing: boolean;
  /** The guesses show, and who is right does not yet. */
  guesses?: boolean;
  /** For the host: take a player's seat away. */
  onKick?: (seat: number) => void;
  onAppeal?: () => void;
  onVote?: (seat: number, vote: Vote) => void;
  /** For the host, once the guesses show: overrule the checker. */
  onJudge?: (seat: number, right: boolean) => void;
}) {
  const t = useTranslations("games.bingo.room");
  const category = useTranslations("games.bingo.categories");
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
                {player.joker && (
                  <small className={s.jokerTag}>
                    {t("jokerPlayed", {
                      category: category(CATEGORY[player.joker]),
                    })}
                  </small>
                )}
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
              {(guesses || player.right !== null) && (
                <span className={s.verdict} data-right={player.right}>
                  <span>{player.answer ?? t("noGuess")}</span>
                  {player.right === null ? null : onJudge ? (
                    <button
                      type="button"
                      className={s.linkButton}
                      onClick={() => onJudge(i, !player.right)}
                    >
                      {t(verdict(player))}
                    </button>
                  ) : (
                    <b>{t(verdict(player))}</b>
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
