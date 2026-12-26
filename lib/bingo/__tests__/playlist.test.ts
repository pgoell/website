import { describe, expect, it } from "vitest";
import {
  matchingPlaylistSongs,
  normalizePlaylistSongs,
  playlistView,
  type RawPlaylistEntry,
} from "../playlist";

const entry = (
  overrides: {
    id?: string;
    name?: string;
    artist?: string;
    date?: string;
    cover?: string | null;
    type?: string;
    is_local?: boolean;
    is_playable?: boolean;
    legacy?: boolean;
  } = {},
): RawPlaylistEntry => {
  const payload = {
    id: overrides.id ?? "1111111111111111111111",
    type: overrides.type ?? "track",
    name: overrides.name ?? "Heroes - 2017 Remaster",
    is_local: overrides.is_local ?? false,
    is_playable: overrides.is_playable ?? true,
    artists: [{ name: overrides.artist ?? "David Bowie" }],
    album: {
      release_date: overrides.date ?? "2017-09-29",
      images:
        overrides.cover === null
          ? []
          : [{ url: overrides.cover ?? "https://i.scdn.co/image/cover" }],
    },
  };
  return overrides.legacy ? { track: payload } : { item: payload };
};

describe("playlist normalization and filtering", () => {
  it("supports both /items and legacy /tracks shapes and cleans titles", () => {
    const songs = normalizePlaylistSongs(
      [
        entry({
          id: "a".repeat(22),
          name: "Heroes - 2017 Remaster",
          date: "2017",
        }),
        entry({
          id: "b".repeat(22),
          name: "Levitating (feat. DaBaby)",
          artist: "Dua Lipa",
          date: "2020-03-27",
          legacy: true,
        }),
      ],
      [],
    );
    expect(songs).toEqual([
      {
        id: "a".repeat(22),
        title: "Heroes",
        artist: "David Bowie",
        year: 2017,
        cover: "https://i.scdn.co/image/cover",
        known: false,
      },
      {
        id: "b".repeat(22),
        title: "Levitating",
        artist: "Dua Lipa",
        year: 2020,
        cover: "https://i.scdn.co/image/cover",
        known: false,
      },
    ]);
  });

  it("matches curated songs by track id or song key for original years", () => {
    const known = [
      {
        id: "curated-id-1",
        title: "Bohemian Rhapsody",
        artist: "Queen",
        year: 1975,
        cover: "https://i.scdn.co/image/curated",
      },
      {
        id: "curated-id-2",
        title: "Heroes",
        artist: "David Bowie",
        year: 1977,
        cover: null,
      },
    ];
    const songs = normalizePlaylistSongs(
      [
        // Different Spotify track (Greatest Hits compilation), matched by key.
        entry({
          id: "comp-track-id",
          name: "Bohemian Rhapsody - Remastered 2011",
          artist: "Queen",
          date: "2011-01-01",
          cover: "https://i.scdn.co/image/comp",
        }),
        // Exact id match, keeps curated year and falls back cover if missing.
        entry({
          id: "curated-id-2",
          name: "Heroes (2017 Remaster)",
          artist: "David Bowie",
          date: "2017",
          cover: null,
        }),
        // Unmatched song keeps Spotify's album year.
        entry({
          id: "unknown-track",
          name: "Starlight",
          artist: "Muse",
          date: "2006-07-03",
        }),
      ],
      known,
    );
    expect(songs).toEqual([
      {
        id: "comp-track-id",
        title: "Bohemian Rhapsody",
        artist: "Queen",
        year: 1975,
        cover: "https://i.scdn.co/image/comp",
        known: true,
      },
      {
        id: "curated-id-2",
        title: "Heroes",
        artist: "David Bowie",
        year: 1977,
        cover: null,
        known: true,
      },
      {
        id: "unknown-track",
        title: "Starlight",
        artist: "Muse",
        year: 2006,
        cover: "https://i.scdn.co/image/cover",
        known: false,
      },
    ]);
  });

  it("skips local files, episodes, unplayable tracks, bad years, and duplicates", () => {
    const songs = normalizePlaylistSongs(
      [
        {
          is_local: true,
          item: { id: "local", name: "Rip", artists: [{ name: "Me" }] },
        },
        entry({ id: "ep", type: "episode", name: "Podcast" }),
        entry({ id: "unp", is_playable: false, name: "Blocked" }),
        entry({ id: "noyear", date: "", name: "No Year" }),
        entry({ id: "dup1", name: "Take On Me", artist: "a-ha", date: "1985" }),
        entry({
          id: "dup2",
          name: "Take On Me - 2015 Remaster",
          artist: "a-ha",
          date: "2015",
        }),
        { item: null },
      ],
      [],
    );
    expect(songs.map((s) => s.id)).toEqual(["dup1"]);
  });

  it("summarizes and filters a playlist by decades", () => {
    const playlist = {
      id: "3cEYpjA9oz9GiPac4AsH4n",
      name: "Road Trip",
      songs: [
        {
          id: "1",
          title: "A",
          artist: "X",
          year: 1995,
          cover: null,
          known: true,
        },
        {
          id: "2",
          title: "B",
          artist: "Y",
          year: 1979,
          cover: null,
          known: false,
        },
        {
          id: "3",
          title: "C",
          artist: "Z",
          year: 1991,
          cover: null,
          known: true,
        },
      ],
    };
    expect(playlistView(playlist)).toEqual({
      id: "3cEYpjA9oz9GiPac4AsH4n",
      name: "Road Trip",
      decades: [1970, 1990],
      known: 2,
      total: 3,
    });
    expect(matchingPlaylistSongs(playlist, []).map((s) => s.id)).toEqual([
      "1",
      "2",
      "3",
    ]);
    expect(matchingPlaylistSongs(playlist, [1990]).map((s) => s.id)).toEqual([
      "1",
      "3",
    ]);
    expect(matchingPlaylistSongs(playlist, [2020])).toEqual([]);
  });
});
