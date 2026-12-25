import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { viewRoom } from "@/lib/bingo/store";
import { readSession, SESSION_COOKIE } from "@/lib/trips/auth";
import { db } from "@/lib/trips/db";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

// The room as one player sees it, polled by everyone in it.
export async function GET(
  req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const user = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  const view = await viewRoom(
    await db(),
    (await params).code.toUpperCase(),
    new URL(req.url).searchParams.get("player"),
    user?.email ?? null,
  );
  if (!view)
    return NextResponse.json(
      { error: "no such room" },
      { status: 404, headers: NO_STORE },
    );
  return NextResponse.json(view, { headers: NO_STORE });
}
