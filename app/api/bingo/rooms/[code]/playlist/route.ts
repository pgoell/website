import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  normalizePlaylistSongs,
  PLAYLIST_PAGES_MAX,
  type RawPlaylistEntry,
} from "@/lib/bingo/playlist";
import { linkedPlaylist } from "@/lib/bingo/rules";
import {
  hasRoom,
  isHost,
  knownSongs,
  setPlaylist,
  viewRoom,
} from "@/lib/bingo/store";
import type { HostPlaylist } from "@/lib/bingo/types";
import { accessToken } from "@/lib/stats/spotify";
import { readSession, SESSION_COOKIE } from "@/lib/trips/auth";
import { db } from "@/lib/trips/db";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };
const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: NO_STORE });

const RAW_ID = /^[A-Za-z0-9]{22}$/;
const SPOTIFY_API = "https://api.spotify.com/v1/";

interface RawHostPlaylist {
  id?: string;
  name?: string;
  items?: { total?: number };
  tracks?: { total?: number };
}

interface RawPlaylistPage {
  items?: RawPlaylistEntry[];
  next?: string | null;
}

const mapSpotifyStatus = (status: number): [number, string] =>
  status === 404
    ? [404, "notFound"]
    : status === 403
      ? [403, "private"]
      : status === 429
        ? [429, "busy"]
        : [502, "failed"];

// The host's own Spotify playlists, for one-tap picking. Returns an empty list
// when Spotify is unavailable or the token has no playlist scope yet.
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const user = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  const code = (await params).code.toUpperCase();
  const sql = await db();
  if (!user || !(await isHost(sql, code, user.email)))
    return json({ error: "not yours to do" }, 403);
  const token = await accessToken();
  if (!token) return json([]);
  const res = await fetch(`${SPOTIFY_API}me/playlists?limit=50`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  }).catch(() => null);
  if (!res?.ok) return json([]);
  const data = (await res.json()) as { items?: RawHostPlaylist[] };
  const playlists: HostPlaylist[] = (data.items ?? []).flatMap((item) => {
    const id = item.id?.trim();
    const name = item.name?.trim();
    const tracks = item.items?.total ?? item.tracks?.total ?? 0;
    return id && name && tracks > 0 ? [{ id, name, tracks }] : [];
  });
  return json(playlists);
}

// Loads a Spotify playlist onto this room so spins draw from it instead of our
// lists. Known songs keep their original year from `bingo.song`.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const user = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  const code = (await params).code.toUpperCase();
  const sql = await db();
  if (!(await hasRoom(sql, code))) return json({ error: "no such room" }, 404);
  if (!user || !(await isHost(sql, code, user.email)))
    return json({ error: "not yours to do" }, 403);

  const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
  const raw = typeof body?.url === "string" ? body.url.trim() : "";
  const id = linkedPlaylist(raw) ?? (RAW_ID.test(raw) ? raw : null);
  if (!id) return json({ error: "badLink" }, 400);

  const token = await accessToken();
  if (!token) return json({ error: "noSpotify" }, 503);
  const headers = { Authorization: `Bearer ${token}` };

  const meta = await fetch(`${SPOTIFY_API}playlists/${id}?fields=id,name`, {
    headers,
    cache: "no-store",
  }).catch(() => null);
  if (!meta) return json({ error: "failed" }, 502);
  if (!meta.ok) {
    const [status, error] = mapSpotifyStatus(meta.status);
    return json({ error }, status);
  }
  const info = (await meta.json()) as { name?: string };
  const name = info.name?.trim() || "Spotify Playlist";

  const entries: RawPlaylistEntry[] = [];
  let next: string | null =
    `${SPOTIFY_API}playlists/${id}/items?market=DE&limit=100`;
  for (let page = 0; page < PLAYLIST_PAGES_MAX && next; page++) {
    const res = await fetch(next, { headers, cache: "no-store" }).catch(
      () => null,
    );
    if (!res) return json({ error: "failed" }, 502);
    if (!res.ok) {
      const [status, error] = mapSpotifyStatus(res.status);
      return json({ error }, status);
    }
    const batch = (await res.json()) as RawPlaylistPage;
    entries.push(...(batch.items ?? []));
    next =
      typeof batch.next === "string" && batch.next.startsWith(SPOTIFY_API)
        ? batch.next
        : null;
  }

  const songs = normalizePlaylistSongs(entries, await knownSongs(sql));
  if (songs.length === 0) return json({ error: "empty" }, 422);

  const refusal = await setPlaylist(sql, code, { id, name, songs }, user.email);
  if (refusal === "missing") return json({ error: "no such room" }, 404);
  if (refusal === "forbidden") return json({ error: "not yours to do" }, 403);

  const player = new URL(req.url).searchParams.get("player");
  const view = await viewRoom(sql, code, player, user.email);
  if (!view) return json({ error: "no such room" }, 404);
  return json(view);
}

// Clears the room's Spotify playlist and switches back to our lists.
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const user = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  const code = (await params).code.toUpperCase();
  const sql = await db();
  const refusal = await setPlaylist(sql, code, null, user?.email ?? null);
  if (refusal === "missing") return json({ error: "no such room" }, 404);
  if (refusal === "forbidden") return json({ error: "not yours to do" }, 403);

  const player = new URL(req.url).searchParams.get("player");
  const view = await viewRoom(sql, code, player, user?.email ?? null);
  if (!view) return json({ error: "no such room" }, 404);
  return json(view);
}
