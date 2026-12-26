import { cookies } from "next/headers";
import { after, NextResponse } from "next/server";
import { parseAction } from "@/lib/bingo/card";
import {
  act,
  dropSong,
  lacksCover,
  saveCover,
  songToPlay,
  viewRoom,
} from "@/lib/bingo/store";
import { accessToken } from "@/lib/stats/spotify";
import { readSession, SESSION_COOKIE } from "@/lib/trips/auth";
import { db } from "@/lib/trips/db";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

const REFUSED = {
  missing: [404, "no such room"],
  forbidden: [403, "not yours to do"],
  refused: [409, "not allowed now"],
} as const;

// Starts a track on the player in the host's browser. The server does it, so
// the page never learns which song it is.
async function play(
  device: string,
  song: { id: string; startMs: number },
): Promise<boolean> {
  const token = await accessToken();
  if (!token) return false;
  const res = await fetch(
    `https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(device)}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        uris: [`spotify:track:${song.id}`],
        position_ms: song.startMs,
      }),
    },
  );
  if (!res.ok) console.error(`Spotify play failed: ${res.status}`);
  return res.ok;
}

// Looks up the cover of a song that plays for the first time, for its reveal.
async function findCover(song: string): Promise<void> {
  const sql = await db();
  if (!(await lacksCover(sql, song))) return;
  const token = await accessToken();
  if (!token) return;
  const res = await fetch(
    `https://api.spotify.com/v1/tracks/${song}?market=DE`,
    { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" },
  );
  if (!res.ok) return console.error(`Spotify cover failed: ${res.status}`);
  const track: { album: { images: { url: string }[] } } = await res.json();
  const url = track.album.images[0]?.url;
  if (url) await saveCover(sql, song, url);
}

// Does one action (`Action` in types.ts). Answers the room as the asker sees it: the marking
// player, or for the host's start and spin the `player` in the query, as in GET.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const action = parseAction(await req.json().catch(() => null));
  if (!action)
    return NextResponse.json(
      { error: "bad action" },
      { status: 400, headers: NO_STORE },
    );
  const user = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  const email = user?.email ?? null;
  const code = (await params).code.toUpperCase();
  const sql = await db();
  const refusal = await act(sql, code, action, email);
  if (refusal) {
    const [status, error] = REFUSED[refusal];
    return NextResponse.json({ error }, { status, headers: NO_STORE });
  }
  if (action.type === "play") {
    const song = await songToPlay(sql, code);
    if (!song || !(await play(action.device, song))) {
      if (song) await dropSong(sql, code, song.id);
      return NextResponse.json(
        { error: "player" },
        { status: 502, headers: NO_STORE },
      );
    }
    after(() => findCover(song.id));
  }
  if (action.type === "react")
    return new Response(null, { status: 204, headers: NO_STORE });
  const player =
    action.type === "mark"
      ? action.player
      : new URL(req.url).searchParams.get("player");
  const view = await viewRoom(sql, code, player, email);
  // The host closed the room.
  if (!view)
    return NextResponse.json(
      { error: "no such room" },
      { status: 404, headers: NO_STORE },
    );
  return NextResponse.json(view, { headers: NO_STORE });
}
