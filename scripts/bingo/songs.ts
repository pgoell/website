/**
 * Finds every song of `scripts/bingo/songs.txt` on Spotify and writes
 * `lib/bingo/songs.json`. A song Spotify does not have, or one whose year is
 * later than its Spotify album, is printed and left out. The search asks for
 * tracks that play in Germany.
 * Usage: SPOTIFY_CLIENT_ID=… SPOTIFY_CLIENT_SECRET=… bun scripts/bingo/songs.ts
 */

const id = process.env.SPOTIFY_CLIENT_ID;
const secret = process.env.SPOTIFY_CLIENT_SECRET;
if (!id || !secret)
  throw new Error("Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET");

const auth = await fetch("https://accounts.spotify.com/api/token", {
  method: "POST",
  headers: {
    Authorization: `Basic ${btoa(`${id}:${secret}`)}`,
    "Content-Type": "application/x-www-form-urlencoded",
  },
  body: "grant_type=client_credentials",
});
const { access_token: token } = (await auth.json()) as { access_token: string };

interface Found {
  id: string;
  name: string;
  artists: { name: string }[];
  album: { release_date: string };
}

const plain = (text: string) =>
  text
    .normalize("NFD")
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z0-9]+/g, "");

async function find(artist: string, title: string): Promise<Found | null> {
  const q = encodeURIComponent(`track:${title} artist:${artist}`);
  for (;;) {
    const res = await fetch(
      `https://api.spotify.com/v1/search?type=track&limit=10&market=DE&q=${q}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after") ?? 2);
      await new Promise((done) => setTimeout(done, wait * 1000));
      continue;
    }
    if (!res.ok) throw new Error(`Spotify search: ${res.status}`);
    const { tracks } = (await res.json()) as { tracks: { items: Found[] } };
    const fits = tracks.items.filter(
      (item) =>
        plain(item.name).startsWith(plain(title)) &&
        item.artists.some((a) => plain(a.name) === plain(artist)) &&
        !/\blive\b|karaoke|remix/i.test(item.name),
    );
    // The earliest album is the nearest to the first release.
    fits.sort((a, b) =>
      a.album.release_date.localeCompare(b.album.release_date),
    );
    return fits[0] ?? null;
  }
}

const lines = (await Bun.file("scripts/bingo/songs.txt").text())
  .split("\n")
  .filter((line) => line && !line.startsWith("#"));

const songs = [];
for (const line of lines) {
  const [genre, year, artist, title] = line.split("|");
  if (!genre || !year || !artist || !title)
    throw new Error(`Bad line: ${line}`);
  const found = await find(artist, title);
  if (!found) {
    console.log(`not found: ${line}`);
    continue;
  }
  if (Number(found.album.release_date.slice(0, 4)) < Number(year)) {
    console.log(`year after Spotify's ${found.album.release_date}: ${line}`);
    continue;
  }
  songs.push({ id: found.id, title, artist, year: Number(year), genre });
}

await Bun.write("lib/bingo/songs.json", `${JSON.stringify(songs, null, 2)}\n`);
console.log(`${songs.length} of ${lines.length} songs written`);
