import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createRoom } from "@/lib/bingo/store";
import { readSession, SESSION_COOKIE } from "@/lib/trips/auth";
import { db } from "@/lib/trips/db";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

// Open a room. A session only exists for an allowed person, so signed in is
// enough.
export async function POST() {
  const user = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!user)
    return NextResponse.json(
      { error: "signed out" },
      { status: 401, headers: NO_STORE },
    );
  const code = await createRoom(await db(), user.email);
  return NextResponse.json({ code }, { headers: NO_STORE });
}
