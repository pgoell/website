import { coverOf } from "@/lib/bingo/store";
import { db } from "@/lib/trips/db";

export const dynamic = "force-dynamic";

// The cover of the song that was just revealed. It comes through here, so no
// player's browser has to call Spotify.
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const url = await coverOf(await db(), (await params).code.toUpperCase());
  const image = url ? await fetch(url).catch(() => null) : null;
  if (!image?.ok)
    return new Response(null, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  return new Response(image.body, {
    headers: {
      "Content-Type": image.headers.get("content-type") ?? "image/jpeg",
      // The address has the number of the spin in it.
      "Cache-Control": "private, max-age=3600",
    },
  });
}
