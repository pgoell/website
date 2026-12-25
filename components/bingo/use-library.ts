"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BingoApiError,
  changeLibrary,
  getLibrary,
  searchSongs,
  suggestSong,
} from "@/lib/bingo/client";
import type {
  Library,
  LibraryAction,
  SearchResponse,
  SuggestRequest,
} from "@/lib/bingo/types";

/** Keys of `games.bingo.library.errors`. */
export type LibraryError = "taken" | "busy" | "failed";

/** The song lists, and the ways to change them or to suggest a song. */
export function useLibrary() {
  const [library, setLibrary] = useState<Library | null>(null);
  const [found, setFound] = useState<SearchResponse | null>(null);
  const [sent, setSent] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<LibraryError | null>(null);

  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      const status = err instanceof BingoApiError ? err.status : 0;
      setError(status === 409 ? "taken" : status === 429 ? "busy" : "failed");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void run(async () => setLibrary(await getLibrary()));
  }, [run]);

  const change = useCallback(
    (action: LibraryAction) =>
      run(async () => setLibrary(await changeLibrary(action))),
    [run],
  );
  const search = useCallback(
    (q: string) => run(async () => setFound(await searchSongs(q))),
    [run],
  );

  /** Suggest a song for a list; `sent` then holds what went out. */
  const suggestOne = useCallback(
    (ask: SuggestRequest) =>
      run(async () => {
        await suggestSong(ask);
        setSent((was) => [...was, `${ask.id} ${ask.genre}`]);
      }),
    [run],
  );

  return { library, found, sent, busy, error, change, search, suggestOne };
}
