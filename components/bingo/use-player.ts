"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { spotifyToken } from "@/lib/bingo/client";

// The parts of Spotify's Web Playback SDK this page uses.
interface Player {
  addListener(event: string, heard: (data: never) => void): void;
  connect(): Promise<boolean>;
  disconnect(): void;
  activateElement(): Promise<void>;
  togglePlay(): Promise<void>;
}
declare global {
  interface Window {
    Spotify?: {
      Player: new (options: {
        name: string;
        getOAuthToken: (give: (token: string) => void) => void;
        volume: number;
      }) => Player;
    };
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

const SDK = "https://sdk.scdn.co/spotify-player.js";

export type PlayerState = "off" | "connecting" | "ready" | "error";

/**
 * The Spotify player in the browser, which makes this tab a speaker. For the
 * host of the room `code` the server starts the songs on `device`, so the
 * page never names them; without a room an admin plays a track with `play`.
 */
export function usePlayer(code: string | null) {
  const [state, setState] = useState<PlayerState>("off");
  const [device, setDevice] = useState<string | null>(null);
  const [paused, setPaused] = useState(true);
  const player = useRef<Player | null>(null);

  useEffect(() => () => player.current?.disconnect(), []);

  /** Call from a tap: browsers let a page make sound only after one. */
  const connect = useCallback(() => {
    setState("connecting");
    const start = () => {
      if (!window.Spotify) return;
      const made = new window.Spotify.Player({
        name: "Song Bingo",
        getOAuthToken: (give) => {
          spotifyToken(code).then(give, () => setState("error"));
        },
        volume: 0.8,
      });
      made.addListener("ready", ({ device_id }: { device_id: string }) => {
        setDevice(device_id);
        setState("ready");
      });
      made.addListener("not_ready", () => {
        setDevice(null);
        setState("connecting");
      });
      for (const failure of [
        "initialization_error",
        "authentication_error",
        "account_error",
      ])
        made.addListener(failure, () => setState("error"));
      made.addListener(
        "player_state_changed",
        (now: { paused: boolean } | null) => setPaused(now?.paused ?? true),
      );
      void made.activateElement();
      void made.connect();
      player.current = made;
    };
    if (window.Spotify) return start();
    window.onSpotifyWebPlaybackSDKReady = start;
    const script = document.createElement("script");
    script.src = SDK;
    script.onerror = () => setState("error");
    document.body.append(script);
  }, [code]);

  /** Call in the tap that starts a song, for phones that ask each time. */
  const wake = useCallback(() => void player.current?.activateElement(), []);
  const toggle = useCallback(() => void player.current?.togglePlay(), []);

  /** Starts a track here. For the lists page, where the song is no secret. */
  const play = useCallback(
    async (track: string) => {
      if (!device) return;
      const res = await fetch(
        `https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(device)}`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${await spotifyToken(code)}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ uris: [`spotify:track:${track}`] }),
        },
      ).catch(() => null);
      if (!res?.ok) setState("error");
    },
    [code, device],
  );

  return { state, device, paused, connect, wake, toggle, play };
}
