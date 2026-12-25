"use client";

import {
  Check,
  Copy,
  Disc3,
  Play,
  RotateCcw,
  Trophy,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { loadPlayerName } from "@/lib/bingo/client";
import { NAME_MAX, type PlayerView } from "@/lib/bingo/types";
import { cn } from "@/lib/utils";
import { BingoCard } from "./bingo-card";
import { useRoom } from "./use-room";
import { Wheel } from "./wheel";

interface BingoRoomProps {
  locale: string;
  code: string;
}

function PlayerList({
  players,
  showProgress,
}: {
  players: PlayerView[];
  showProgress: boolean;
}) {
  const t = useTranslations("games.bingo.room");

  return (
    <div className="w-full max-w-sm rounded-xl border border-border bg-card p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between text-xs uppercase tracking-wider text-muted-foreground">
        <span className="flex items-center gap-1.5 font-semibold">
          <Users className="size-3.5" />
          {t("players")}
        </span>
        <span>{players.length}</span>
      </div>

      {players.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noPlayers")}</p>
      ) : (
        <ul className="space-y-1.5">
          {players.map((player, index) => (
            <li
              key={`${player.name}-${index}`}
              className={cn(
                "flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm",
                player.me
                  ? "border-primary/60 bg-primary/10"
                  : "border-border/50 bg-background/50",
              )}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="truncate font-medium text-card-foreground">
                  {player.name}
                </span>
                {player.me && (
                  <span className="shrink-0 rounded-sm bg-primary/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary">
                    {t("you")}
                  </span>
                )}
              </div>

              {showProgress && (
                <div className="flex items-center gap-2 shrink-0">
                  {player.bingo && (
                    <span className="inline-flex items-center gap-1 rounded-sm bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">
                      <Trophy className="size-3" />
                      {t("bingo")}
                    </span>
                  )}
                  <span className="font-mono text-xs text-muted-foreground">
                    {t("markedCount", { count: player.marked })}
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function BingoRoom({ locale, code }: BingoRoomProps) {
  const t = useTranslations("games.bingo");
  const upperCode = code.toUpperCase();
  const { room, loading, notFound, error, busy, join, start, spin, mark } =
    useRoom(upperCode);

  const [name, setName] = useState("");
  const [copied, setCopied] = useState(false);
  const [confirmNewRound, setConfirmNewRound] = useState(false);

  useEffect(() => {
    setName(loadPlayerName());
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    await join(name);
  };

  const handleNewRound = async () => {
    setConfirmNewRound(false);
    await start();
  };

  if (loading) {
    return (
      <p className="py-12 text-center text-sm text-muted-foreground">
        {t("room.loading")}
      </p>
    );
  }

  if (notFound) {
    return (
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 text-center shadow-md space-y-4">
        <h2 className="text-lg font-bold text-card-foreground">
          {t("room.notFoundTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t("room.notFoundBody", { code: upperCode })}
        </p>
        <Button asChild variant="outline" className="w-full">
          <Link href={`/${locale}/games/bingo`}>{t("room.backHome")}</Link>
        </Button>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 text-center shadow-md space-y-4">
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button asChild variant="outline" className="w-full">
          <Link href={`/${locale}/games/bingo`}>{t("room.backHome")}</Link>
        </Button>
      </div>
    );
  }

  const isJoined = room.players.some((p) => p.me) || room.me !== null;

  if (!isJoined) {
    return (
      <div className="w-full max-w-sm space-y-4">
        <form
          onSubmit={handleJoin}
          className="rounded-xl border border-border bg-card p-5 shadow-md space-y-4"
        >
          <p className="text-sm text-muted-foreground">
            {t("room.joinPrompt", { code: room.code })}
          </p>

          <div className="space-y-1.5">
            <label
              htmlFor="bingo-join-name"
              className="block text-xs font-medium uppercase tracking-wider text-muted-foreground"
            >
              {t("home.nameLabel")}
            </label>
            <input
              id="bingo-join-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, NAME_MAX))}
              placeholder={t("home.namePlaceholder")}
              maxLength={NAME_MAX}
              autoComplete="nickname"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={busy || !name.trim()}
          >
            {busy ? t("room.joining") : t("room.joinButton")}
          </Button>
        </form>
      </div>
    );
  }

  if (room.phase === "lobby") {
    return (
      <div className="flex w-full max-w-sm flex-col items-center gap-5">
        <div className="w-full rounded-xl border border-border bg-card p-5 text-center shadow-md space-y-3">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">
            {t("room.roomCode")}
          </p>
          <p className="font-mono text-4xl sm:text-5xl font-bold tracking-[0.25em] text-card-foreground pl-[0.25em]">
            {room.code}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopy}
          >
            {copied ? (
              <>
                <Check className="size-4" />
                {t("room.copied")}
              </>
            ) : (
              <>
                <Copy className="size-4" />
                {t("room.copyLink")}
              </>
            )}
          </Button>
        </div>

        {error && (
          <p
            role="alert"
            className="w-full text-center text-sm text-destructive"
          >
            {error}
          </p>
        )}

        <PlayerList players={room.players} showProgress={false} />

        {room.host ? (
          <Button
            type="button"
            size="lg"
            className="w-full"
            onClick={start}
            disabled={busy || room.players.length === 0}
          >
            <Play className="size-4" />
            {t("room.startRound")}
          </Button>
        ) : (
          <p className="text-center text-sm text-muted-foreground">
            {t("room.waitingForHost")}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex w-full max-w-sm flex-col items-center gap-5">
      <div className="flex w-full items-center justify-between rounded-lg border border-border bg-card px-3.5 py-2 shadow-xs">
        <div className="flex items-center gap-2">
          <span className="text-xs uppercase tracking-wider text-muted-foreground">
            {t("room.roomCode")}
          </span>
          <span className="font-mono text-base font-bold tracking-[0.2em] text-card-foreground">
            {room.code}
          </span>
        </div>
        <Button type="button" variant="ghost" size="xs" onClick={handleCopy}>
          {copied ? (
            <>
              <Check className="size-3" />
              {t("room.copied")}
            </>
          ) : (
            <>
              <Copy className="size-3" />
              {t("room.copyLink")}
            </>
          )}
        </Button>
      </div>

      {error && (
        <p role="alert" className="w-full text-center text-sm text-destructive">
          {error}
        </p>
      )}

      <Wheel spin={room.spin} isHost={room.host} />

      {room.host && (
        <div className="w-full space-y-2">
          <div className="flex gap-2">
            <Button
              type="button"
              size="lg"
              className="flex-1"
              onClick={spin}
              disabled={busy}
            >
              <Disc3 className="size-4" />
              {t("room.spin")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => setConfirmNewRound((v) => !v)}
              disabled={busy}
            >
              <RotateCcw className="size-4" />
              {t("room.newRound")}
            </Button>
          </div>

          {confirmNewRound && (
            <div className="rounded-lg border border-border bg-card p-3 space-y-2.5 shadow-xs">
              <p className="text-xs text-card-foreground">
                {t("room.newRoundConfirm")}
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="flex-1"
                  onClick={handleNewRound}
                  disabled={busy}
                >
                  {t("room.confirm")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => setConfirmNewRound(false)}
                >
                  {t("room.cancel")}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {room.me && (
        <BingoCard
          card={room.me.card}
          marks={room.me.marks}
          activeColor={room.spin?.color ?? null}
          canMark={room.me.canMark}
          disabled={busy}
          onMark={mark}
        />
      )}

      <PlayerList players={room.players} showProgress={true} />
    </div>
  );
}
