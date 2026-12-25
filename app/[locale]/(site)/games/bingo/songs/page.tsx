import { getTranslations } from "next-intl/server";
import { SongLibrary } from "@/components/bingo";
import { AppPage } from "@/components/site/app-page";

/** The song lists: anyone reads them and suggests songs, admins edit. */
export default async function BingoSongsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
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
