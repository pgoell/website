import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { accessToken } from "@/lib/stats/spotify";
import { readSession, SESSION_COOKIE } from "@/lib/trips/auth";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };
const answer = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: NO_STORE });

// The Spotify token for an admin who listens to songs on the lists page. It
// carries the owner's whole Spotify grant, so signed-in people only.
export async function GET() {
  const user = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!user) return answer({ error: "signed out" }, 401);
  const token = await accessToken();
  return token ? answer({ token }) : answer({ error: "no Spotify" }, 503);
}
