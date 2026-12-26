"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BingoApiError,
  clearRoomPlaylist,
  getRoom,
  joinRoom,
  loadPlayerId,
  loadRoomPlaylist,
  savePlayerId,
  savePlayerName,
  sendAction,
} from "@/lib/bingo/client";
import type {
  Action,
  Color,
  Decades,
  ReactEvent,
  Reaction,
  RoomView,
  Rules,
  Vote,
} from "@/lib/bingo/types";

const POLL_MS = 1500;
/** While the room's events come in, only as a net below them. */
const IDLE_POLL_MS = 15000;
/** How long an emoji floats, and the least time between two of one's own. */
const FLOAT_MS = 4000;
const REACT_MS = 250;
const FLOATS_MAX = 40;

/** Keys of `games.bingo.errors`. */
export type RoomError = "full" | "refused" | "player" | "failed";

/** Keys of `games.bingo.room.playlist.errors`. */
export type PlaylistError =
  | "badLink"
  | "notFound"
  | "private"
  | "empty"
  | "busy"
  | "noSpotify"
  | "failed";

/** An emoji on its way up the screen, starting at `left` percent. */
export interface Float extends ReactEvent {
  id: number;
  left: number;
}

export interface UseRoomResult {
  room: RoomView | null;
  floats: Float[];
  react: (emoji: Reaction) => void;
  joinTeam: (team: number) => Promise<void>;
  /** The list the next song comes from, for the player whose turn it is. */
  pick: (genre: string) => Promise<void>;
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
  /** Loads a Spotify playlist onto this room; returns an error key or null. */
  setPlaylist: (url: string) => Promise<PlaylistError | null>;
  /** Clears the room's Spotify playlist and returns to our lists. */
  clearPlaylist: () => Promise<void>;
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
  const [floats, setFloats] = useState<Float[]>([]);

  const playerIdRef = useRef<string | null>(null);
  const seqRef = useRef(0);
  const actingRef = useRef(0);
  // Actions go out one by one: two quick taps must not overtake each other.
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const pollErrorRef = useRef(false);
  const stoppedRef = useRef(false);
  // The room changed while an action was on its way.
  const missedRef = useRef(false);
  const askedAtRef = useRef(0);

  const fetchLatest = useCallback(
    async (signal?: AbortSignal) => {
      // An action answers the room itself; a poll beside it could bring back
      // the room from before.
      if (actingRef.current > 0) {
        missedRef.current = true;
        return;
      }
      askedAtRef.current = performance.now();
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
    let events: EventSource | null = null;
    const floating = new Set<ReturnType<typeof setTimeout>>();
    let floated = 0;

    const poll = () => {
      if (stoppedRef.current || document.hidden) return;
      controller?.abort();
      controller = new AbortController();
      void fetchLatest(controller.signal);
    };

    const startPolling = () => {
      if (timer !== null || stoppedRef.current || document.hidden) return;
      timer = setInterval(() => {
        const told = events?.readyState === EventSource.OPEN;
        if (!told || performance.now() - askedAtRef.current > IDLE_POLL_MS)
          poll();
        if (stoppedRef.current) stopPolling();
      }, POLL_MS);
      events = new EventSource(`/api/bingo/rooms/${upperCode}/events`);
      events.onmessage = poll;
      events.addEventListener("react", (e) => {
        const said = JSON.parse((e as MessageEvent<string>).data) as ReactEvent;
        const id = floated++;
        const left = 8 + Math.random() * 80;
        setFloats((was) => [
          ...was.slice(1 - FLOATS_MAX),
          { ...said, id, left },
        ]);
        const gone = setTimeout(() => {
          floating.delete(gone);
          setFloats((was) => was.filter((f) => f.id !== id));
        }, FLOAT_MS);
        floating.add(gone);
      });
    };

    const stopPolling = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      events?.close();
      events = null;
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
      floating.forEach(clearTimeout);
      setFloats([]);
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
        if (missedRef.current && actingRef.current === 0) {
          missedRef.current = false;
          if (!stoppedRef.current) void fetchLatest();
        }
      }
    },
    [upperCode, fetchLatest],
  );

  const reactedRef = useRef(0);
  const react = useCallback(
    (emoji: Reaction) => {
      const player = playerIdRef.current;
      const now = performance.now();
      if (!player || now - reactedRef.current < REACT_MS) return;
      reactedRef.current = now;
      // One that gets lost is no loss.
      sendAction(upperCode, { type: "react", player, emoji }).catch(() => {});
    },
    [upperCode],
  );
  const joinTeam = useCallback(
    async (team: number) => {
      const player = playerIdRef.current;
      if (player) await act({ type: "team", player, team });
    },
    [act],
  );
  const pick = useCallback(
    async (genre: string) => {
      const player = playerIdRef.current;
      if (player) await act({ type: "pick", player, genre });
    },
    [act],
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
  const setPlaylist = useCallback(
    async (url: string): Promise<PlaylistError | null> => {
      setBusy(true);
      pollErrorRef.current = false;
      actingRef.current += 1;
      const seq = ++seqRef.current;
      try {
        const sent = queueRef.current.then(() =>
          loadRoomPlaylist(upperCode, url, playerIdRef.current),
        );
        queueRef.current = sent.catch(() => {});
        const next = await sent;
        if (seq >= seqRef.current) setRoom(next);
        return null;
      } catch (err) {
        if (err instanceof BingoApiError) {
          if (err.status === 404 && err.message === "no such room") {
            stoppedRef.current = true;
            setNotFound(true);
            setRoom(null);
            return "failed";
          }
          const known: PlaylistError[] = [
            "badLink",
            "notFound",
            "private",
            "empty",
            "busy",
            "noSpotify",
          ];
          if (known.includes(err.message as PlaylistError))
            return err.message as PlaylistError;
        }
        return "failed";
      } finally {
        actingRef.current -= 1;
        setBusy(false);
        if (missedRef.current && actingRef.current === 0) {
          missedRef.current = false;
          if (!stoppedRef.current) void fetchLatest();
        }
      }
    },
    [upperCode, fetchLatest],
  );
  const clearPlaylist = useCallback(async () => {
    setBusy(true);
    setError(null);
    pollErrorRef.current = false;
    actingRef.current += 1;
    const seq = ++seqRef.current;
    try {
      const sent = queueRef.current.then(() =>
        clearRoomPlaylist(upperCode, playerIdRef.current),
      );
      queueRef.current = sent.catch(() => {});
      const next = await sent;
      if (seq >= seqRef.current) setRoom(next);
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
      if (missedRef.current && actingRef.current === 0) {
        missedRef.current = false;
        if (!stoppedRef.current) void fetchLatest();
      }
    }
  }, [upperCode, fetchLatest]);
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

  // Nobody tells when a hint is due: ask for it then.
  const hintIn = room?.hintIn ?? null;
  useEffect(() => {
    if (hintIn === null) return;
    const timer = setTimeout(() => void fetchLatest(), hintIn + 150);
    return () => clearTimeout(timer);
  }, [hintIn, fetchLatest]);

  return {
    room,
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
  };
}
