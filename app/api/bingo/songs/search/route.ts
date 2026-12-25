import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { cleanTitle, linkedTrack } from "@/lib/bingo/rules";
import type { SearchResponse } from "@/lib/bingo/types";
import { accessToken } from "@/lib/stats/spotify";
import { readSession, SESSION_COOKIE } from "@/lib/trips/auth";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };
const answer = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: NO_STORE });

interface Found {
  id: string;
  name: string;
  artists: { name: string }[];
  album: { release_date: string };
}

// Links looked up by people who are not signed in, all together, per minute: the
// Spotify app behind this also feeds the home page.
const OPEN_PER_MINUTE = 10;
let minute = 0;
let asked = 0;
// Spotify said when it takes searches again. Asking earlier only prolongs it.
let closedUntil = 0;

function tooMany(): boolean {
  const now = Math.floor(Date.now() / 60000);
  if (now !== minute) {
    minute = now;
    asked = 0;
  }
  asked += 1;
  return asked > OPEN_PER_MINUTE;
}

// Tracks on Spotify for the words typed on the song lists page, those that
// play in Germany, or the one track of a pasted link. Spotify allows few
// searches a day, so only signed-in people search; anyone may paste a link.
export async function GET(req: Request) {
  const user = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  const q = new URL(req.url).searchParams.get("q")?.trim();
  if (!q) return answer([]);
  const track = linkedTrack(q);
  if (!user && !track) return answer({ error: "a link only" }, 403);
  if (!user && tooMany()) return answer({ error: "too many" }, 429);
  const token = await accessToken();
  if (!token) return answer({ error: "no Spotify" }, 503);
  if (!track && Date.now() < closedUntil)
    return answer({ error: "too many" }, 429);
  const res = await fetch(
    track
      ? `https://api.spotify.com/v1/tracks/${track}?market=DE`
      : `https://api.spotify.com/v1/search?type=track&limit=10&market=DE&q=${encodeURIComponent(q)}`,
    { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" },
  );
  if (res.status === 429) {
    if (!track)
      closedUntil =
        Date.now() + Number(res.headers.get("retry-after") ?? 60) * 1000;
    return answer({ error: "too many" }, 429);
  }
  if (track && (res.status === 404 || res.status === 400)) return answer([]);
  if (!res.ok) return answer({ error: "Spotify" }, 502);
  const items: Found[] = track
    ? [await res.json()]
    : (await res.json()).tracks.items;
  const found: SearchResponse = items.map((item) => ({
    id: item.id,
    title: cleanTitle(item.name),
    artist: item.artists[0]?.name ?? "",
    year: Number(item.album.release_date.slice(0, 4)),
  }));
  return answer(found);
}
