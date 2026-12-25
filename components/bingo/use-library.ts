"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BingoApiError,
  changeLibrary,
  getLibrary,
  searchSongs,
} from "@/lib/bingo/client";
import type { Library, LibraryAction, SearchResponse } from "@/lib/bingo/types";

/** Keys of `games.bingo.library.errors`. */
export type LibraryError = "taken" | "failed";

/** The song lists and the ways to change them, for the editor. */
export function useLibrary() {
  const [library, setLibrary] = useState<Library | null>(null);
  const [found, setFound] = useState<SearchResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<LibraryError | null>(null);

  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(
        err instanceof BingoApiError && err.status === 409 ? "taken" : "failed",
      );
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

  return { library, found, busy, error, change, search };
}
