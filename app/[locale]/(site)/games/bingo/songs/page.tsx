import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SongLibrary } from "@/components/bingo";
import { AppPage } from "@/components/site/app-page";
import { readSession, SESSION_COOKIE } from "@/lib/trips/auth";
import { signInHref } from "@/lib/trips/private";

/** The song lists, for whoever is signed in to look through and change. */
export default async function BingoSongsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const here = `/${locale}/games/bingo/songs`;
  if (!(await readSession((await cookies()).get(SESSION_COOKIE)?.value)))
    redirect(signInHref(here));
  const t = await getTranslations("games.bingo");

  return (
    <AppPage
      up={{ href: `/${locale}/games/bingo`, label: t("title") }}
      title={t("library.title")}
      sub={t("library.sub")}
    >
      <SongLibrary />
    </AppPage>
  );
}
