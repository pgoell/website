"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BingoApiError,
  getRoom,
  joinRoom,
  loadPlayerId,
  savePlayerId,
  savePlayerName,
  sendAction,
} from "@/lib/bingo/client";
import type {
  Action,
  Color,
  Decades,
  RoomView,
  Rules,
  Vote,
} from "@/lib/bingo/types";

const POLL_MS = 1500;

/** Keys of `games.bingo.errors`. */
export type RoomError = "full" | "refused" | "player" | "failed";

export interface UseRoomResult {
  room: RoomView | null;
  loading: boolean;
  notFound: boolean;
  error: RoomError | null;
  busy: boolean;
  join: (name: string) => Promise<boolean>;
  start: () => Promise<void>;
  /** With music, the spin also draws a song; `play` then starts it. */
  spin: (music: boolean) => Promise<void>;
  /** Starts the hidden song on the host's Spotify player, or once more. */
  play: (device: string) => Promise<void>;
  /** Every song may come again, also those the host has played. */
  forget: () => Promise<void>;
  setRules: (rules: Rules) => Promise<void>;
  /** Guess this colour instead of the spin's. */
  joker: (color: Color) => Promise<void>;
  reveal: () => Promise<void>;
  setGenres: (genres: string[]) => Promise<void>;
  setDecades: (decades: Decades) => Promise<void>;
  answer: (text: string) => Promise<void>;
  /** The host overrules the checker for the player in this seat. */
  judge: (seat: number, right: boolean) => Promise<void>;
  /** Back to the lobby, with the players seated or every seat cleared. */
  toLobby: (keep: boolean) => Promise<void>;
  kick: (seat: number) => Promise<void>;
  close: () => Promise<void>;
  /** Give the others ten seconds more to guess. */
  hurry: () => Promise<void>;
  /** Ask the others to let the own guess count. */
  appeal: () => Promise<void>;
  /** Vote on the appeal of the player in this seat. */
  vote: (seat: number, vote: Vote) => Promise<void>;
  mark: (cell: number) => Promise<void>;
}

function toError(err: unknown): RoomError {
  const status = err instanceof BingoApiError ? err.status : 0;
  return status === 409 ? "refused" : status === 502 ? "player" : "failed";
}

/** A room, kept up to date. `tv` asks for it as the big screen shows it. */
export function useRoom(code: string, tv = false): UseRoomResult {
  const upperCode = code.toUpperCase();
  const [room, setRoom] = useState<RoomView | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<RoomError | null>(null);
  const [busy, setBusy] = useState(false);

  const playerIdRef = useRef<string | null>(null);
  const seqRef = useRef(0);
  const actingRef = useRef(0);
  // Actions go out one by one: two quick taps must not overtake each other.
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const pollErrorRef = useRef(false);
  const stoppedRef = useRef(false);

  const fetchLatest = useCallback(
    async (signal?: AbortSignal) => {
      // An action answers the room itself; a poll beside it could bring back
      // the room from before.
      if (actingRef.current > 0) return;
      const seq = ++seqRef.current;
      try {
        const next = await getRoom(upperCode, playerIdRef.current, signal, tv);
        if (seq < seqRef.current) return;
        setRoom(next);
        setNotFound(false);
        if (pollErrorRef.current) {
          pollErrorRef.current = false;
          setError(null);
        }
      } catch (err) {
        if (signal?.aborted || seq < seqRef.current) return;
        if (err instanceof BingoApiError && err.status === 404) {
          stoppedRef.current = true;
          setRoom(null);
          setNotFound(true);
          setError(null);
        } else {
          pollErrorRef.current = true;
          setError(toError(err));
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [upperCode, tv],
  );

  useEffect(() => {
    playerIdRef.current = loadPlayerId(upperCode);
    stoppedRef.current = false;
    setRoom(null);
    setLoading(true);
    setNotFound(false);
    setError(null);

    let timer: ReturnType<typeof setInterval> | null = null;
    let controller: AbortController | null = null;

    const poll = () => {
      if (stoppedRef.current || document.hidden) return;
      controller?.abort();
      controller = new AbortController();
      void fetchLatest(controller.signal);
    };

    const startPolling = () => {
      if (timer !== null || stoppedRef.current || document.hidden) return;
      timer = setInterval(poll, POLL_MS);
    };

    const stopPolling = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      controller?.abort();
      controller = null;
    };

    const onVisibility = () => {
      if (document.hidden) {
        stopPolling();
      } else {
        poll();
        startPolling();
      }
    };

    poll();
    startPolling();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stopPolling();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [upperCode, fetchLatest]);

  const join = useCallback(
    async (name: string): Promise<boolean> => {
      const trimmed = name.trim();
      if (!trimmed) return false;
      setBusy(true);
      setError(null);
      pollErrorRef.current = false;
      try {
        const { playerId } = await joinRoom(upperCode, trimmed);
        savePlayerId(upperCode, playerId);
        savePlayerName(trimmed);
        playerIdRef.current = playerId;
        await fetchLatest();
        return true;
      } catch (err) {
        if (err instanceof BingoApiError && err.status === 404) {
          stoppedRef.current = true;
          setNotFound(true);
          setRoom(null);
        } else {
          setError(toError(err) === "refused" ? "full" : "failed");
        }
        return false;
      } finally {
        setBusy(false);
      }
    },
    [upperCode, fetchLatest],
  );

  const act = useCallback(
    async (action: Action) => {
      setBusy(true);
      setError(null);
      pollErrorRef.current = false;
      actingRef.current += 1;
      const seq = ++seqRef.current;
      try {
        const sent = queueRef.current.then(() =>
          sendAction(upperCode, action, playerIdRef.current),
        );
        queueRef.current = sent.catch(() => {});
        const next = await sent;
        if (seq < seqRef.current) return;
        setRoom(next);
      } catch (err) {
        if (err instanceof BingoApiError && err.status === 404) {
          stoppedRef.current = true;
          setNotFound(true);
          setRoom(null);
        } else {
          setError(toError(err));
        }
      } finally {
        actingRef.current -= 1;
        setBusy(false);
      }
    },
    [upperCode],
  );

  const start = useCallback(() => act({ type: "start" }), [act]);
  const spin = useCallback(
    (music: boolean) => act({ type: "spin", music }),
    [act],
  );
  const play = useCallback(
    (device: string) => act({ type: "play", device }),
    [act],
  );
  const forget = useCallback(() => act({ type: "forget" }), [act]);
  const setRules = useCallback(
    (rules: Rules) => {
      setRoom((was) => was && { ...was, rules });
      return act({ type: "rules", rules });
    },
    [act],
  );
  const reveal = useCallback(() => act({ type: "reveal" }), [act]);
  const setDecades = useCallback(
    (decades: Decades) => {
      // Shown at once: the next tap builds on this one, not on the answer.
      setRoom((was) => was && { ...was, decades });
      return act({ type: "decades", decades });
    },
    [act],
  );
  const setGenres = useCallback(
    (genres: string[]) => {
      setRoom((was) => was && { ...was, genres });
      return act({ type: "genres", genres });
    },
    [act],
  );
  const mark = useCallback(
    async (cell: number) => {
      const player = playerIdRef.current;
      if (player) await act({ type: "mark", player, cell });
    },
    [act],
  );

  const joker = useCallback(
    async (color: Color) => {
      const player = playerIdRef.current;
      if (player) await act({ type: "joker", player, color });
    },
    [act],
  );
  const answer = useCallback(
    async (text: string) => {
      const player = playerIdRef.current;
      if (player) await act({ type: "answer", player, text });
    },
    [act],
  );
  const judge = useCallback(
    (seat: number, right: boolean) => act({ type: "judge", seat, right }),
    [act],
  );

  const toLobby = useCallback(
    (keep: boolean) => act({ type: "lobby", keep }),
    [act],
  );
  const kick = useCallback(
    (seat: number) => act({ type: "kick", seat }),
    [act],
  );
  const close = useCallback(() => act({ type: "close" }), [act]);
  const hurry = useCallback(async () => {
    const player = playerIdRef.current;
    if (player) await act({ type: "hurry", player });
  }, [act]);
  const appeal = useCallback(async () => {
    const player = playerIdRef.current;
    if (player) await act({ type: "appeal", player });
  }, [act]);
  const vote = useCallback(
    async (seat: number, v: Vote) => {
      const player = playerIdRef.current;
      if (player) await act({ type: "vote", player, seat, vote: v });
    },
    [act],
  );

  // The song shows when the countdown ends, not at the next poll.
  const revealIn = room?.revealIn ?? null;
  useEffect(() => {
    if (revealIn === null) return;
    const timer = setTimeout(() => void fetchLatest(), revealIn + 150);
    return () => clearTimeout(timer);
  }, [revealIn, fetchLatest]);

  return {
    room,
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
    answer,
    judge,
    toLobby,
    kick,
    close,
    hurry,
    appeal,
    vote,
    mark,
  };
}
