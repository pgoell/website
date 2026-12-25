import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isHost } from "@/lib/bingo/store";
import { accessToken } from "@/lib/stats/spotify";
import { readSession, SESSION_COOKIE } from "@/lib/trips/auth";
import { db } from "@/lib/trips/db";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

// The Spotify token for the player in the host's browser. It carries the
// owner's whole Spotify grant, so only the host of this room gets it.
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const user = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  const code = (await params).code.toUpperCase();
  if (!user || !(await isHost(await db(), code, user.email)))
    return NextResponse.json(
      { error: "not yours to do" },
      { status: 403, headers: NO_STORE },
    );
  const token = await accessToken();
  if (!token)
    return NextResponse.json(
      { error: "no Spotify" },
      { status: 503, headers: NO_STORE },
    );
  return NextResponse.json({ token }, { headers: NO_STORE });
}
