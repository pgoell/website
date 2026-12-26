import { describe, expect, it } from "vitest";
import {
  cleanTitle,
  isOtherVersion,
  linkedPlaylist,
  linkedTrack,
  songKey,
} from "../rules";
import list from "../songs.json";

describe("the rules for the lists", () => {
  it("knows another version by its Spotify title", () => {
    for (const title of [
      "Hello - Live at Wembley",
      "Halo (Live)",
      "Levels - Skrillex Remix",
      "Love Story (Taylor’s Version)".replace("’", "'"),
      "Creep - Acoustic",
      "Dancing Queen [Karaoke Version]",
    ])
      expect(isOtherVersion(title), title).toBe(true);
    for (const title of [
      "Live Forever",
      "Live and Let Die - Remastered 2010",
      "Levitating (feat. DaBaby)",
      "One More Time - Radio Edit",
      "Music Sounds Better With You - Original Mix",
      "I'm Good (Blue)",
    ])
      expect(isOtherVersion(title), title).toBe(false);
  });

  it("lets every song of the first lists through", () => {
    expect(list.filter((s) => isOtherVersion(s.title))).toEqual([]);
    expect(new Set(list.map(songKey)).size).toBe(list.length);
  });

  it("drops what Spotify adds and keeps what belongs to the title", () => {
    expect(cleanTitle("Heroes - 2017 Remaster")).toBe("Heroes");
    expect(cleanTitle("Levitating (feat. DaBaby)")).toBe("Levitating");
    expect(cleanTitle("I Got You (I Feel Good)")).toBe(
      "I Got You (I Feel Good)",
    );
    expect(cleanTitle("Hello - Live at Wembley")).toBe(
      "Hello - Live at Wembley",
    );
  });

  it("sees two tracks of one song as the same", () => {
    const artist = "Dua Lipa";
    expect(songKey({ artist, title: "Levitating (feat. DaBaby)" })).toBe(
      songKey({ artist, title: "Levitating" }),
    );
    expect(songKey({ artist: "Adele", title: "Hello" })).not.toBe(
      songKey({ artist: "Lionel Richie", title: "Hello" }),
    );
  });

  it("finds the track in a pasted link", () => {
    const id = "1ZPlNanZsJSPK5h9YZZFbZ";
    expect(linkedTrack(`https://open.spotify.com/track/${id}?si=x`)).toBe(id);
    expect(linkedTrack(`https://open.spotify.com/intl-de/track/${id}`)).toBe(
      id,
    );
    expect(linkedTrack(`spotify:track:${id}`)).toBe(id);
    expect(linkedTrack("abba waterloo")).toBeNull();
    expect(linkedTrack(`https://evil.example/track/${id}`)).toBeNull();
  });

  it("finds the playlist in a pasted link", () => {
    const id = "3cEYpjA9oz9GiPac4AsH4n";
    expect(linkedPlaylist(`https://open.spotify.com/playlist/${id}?si=x`)).toBe(
      id,
    );
    expect(
      linkedPlaylist(`https://open.spotify.com/intl-de/playlist/${id}`),
    ).toBe(id);
    expect(linkedPlaylist(`spotify:playlist:${id}`)).toBe(id);
    expect(linkedPlaylist(`https://open.spotify.com/track/${id}`)).toBeNull();
    expect(linkedPlaylist(`https://evil.example/playlist/${id}`)).toBeNull();
  });
});
