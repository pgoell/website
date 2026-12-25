import { cookies } from "next/headers";
import { NextResponse } from "next/server";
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

// Tracks on Spotify for the words typed in the list editor, those that play
// in Germany. Signed-in people only.
export async function GET(req: Request) {
  const user = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!user) return answer({ error: "signed out" }, 401);
  const q = new URL(req.url).searchParams.get("q")?.trim();
  if (!q) return answer([]);
  const token = await accessToken();
  if (!token) return answer({ error: "no Spotify" }, 503);
  const res = await fetch(
    `https://api.spotify.com/v1/search?type=track&limit=10&market=DE&q=${encodeURIComponent(q)}`,
    { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" },
  );
  if (!res.ok) return answer({ error: "Spotify" }, 502);
  const { tracks } = (await res.json()) as { tracks: { items: Found[] } };
  const found: SearchResponse = tracks.items.map((item) => ({
    id: item.id,
    title: item.name,
    artist: item.artists[0]?.name ?? "",
    year: Number(item.album.release_date.slice(0, 4)),
  }));
  return answer(found);
}
