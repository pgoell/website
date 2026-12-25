"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadVolume, saveVolume, spotifyToken } from "@/lib/bingo/client";

// The parts of Spotify's Web Playback SDK this page uses.
interface Player {
  addListener(event: string, heard: (data: never) => void): void;
  connect(): Promise<boolean>;
  disconnect(): void;
  activateElement(): Promise<void>;
  togglePlay(): Promise<void>;
  seek(ms: number): Promise<void>;
  setVolume(volume: number): Promise<void>;
}
interface SdkState {
  paused: boolean;
  position: number;
  duration: number;
  track_window: {
    current_track: {
      name: string;
      artists: { name: string }[];
      album: { images: { url: string }[] };
    } | null;
  };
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

/** What this tab has on, playing or paused. Times in milliseconds. */
export interface NowPlaying {
  paused: boolean;
  position: number;
  duration: number;
  /** As Spotify names it. A game must not show these before the reveal. */
  title: string;
  artist: string;
  cover?: string;
}

export type PlayerState = "off" | "connecting" | "ready" | "error";

/**
 * The Spotify player in the browser, which makes this tab a speaker. For the
 * host of the room `code` the server starts the songs on `device`, so the
 * page never names them; without a room an admin plays a track with `play`.
 */
export function usePlayer(code: string | null) {
  const [state, setState] = useState<PlayerState>("off");
  const [device, setDevice] = useState<string | null>(null);
  const [now, setNow] = useState<NowPlaying | null>(null);
  const [volume, setVolume] = useState(0.8);
  const player = useRef<Player | null>(null);

  useEffect(() => setVolume(loadVolume()), []);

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
        volume: loadVolume(),
      });
      made.addListener("ready", ({ device_id }: { device_id: string }) => {
        setDevice(device_id);
        setState("ready");
      });
      made.addListener("not_ready", () => {
        setDevice(null);
        setNow(null);
        setState("connecting");
      });
      for (const failure of [
        "initialization_error",
        "authentication_error",
        "account_error",
      ])
        made.addListener(failure, () => setState("error"));
      // Null once another device took over.
      made.addListener("player_state_changed", (state: SdkState | null) => {
        const track = state?.track_window.current_track;
        setNow(
          state && track
            ? {
                paused: state.paused,
                position: state.position,
                duration: state.duration,
                title: track.name,
                artist: track.artists.map((a) => a.name).join(", "),
                cover: track.album.images[0]?.url,
              }
            : null,
        );
      });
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
  const seek = useCallback((ms: number) => void player.current?.seek(ms), []);

  /** 0 to 1, kept for next time. iPhones leave it to their own buttons. */
  const changeVolume = useCallback((to: number) => {
    setVolume(to);
    saveVolume(to);
    void player.current?.setVolume(to);
  }, []);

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

  return {
    state,
    device,
    now,
    volume,
    connect,
    wake,
    toggle,
    seek,
    changeVolume,
    play,
  };
}
