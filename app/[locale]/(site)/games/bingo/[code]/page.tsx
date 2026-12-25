import { getTranslations } from "next-intl/server";
import { BingoRoom } from "@/components/bingo";
import { AppPage } from "@/components/site/app-page";

interface BingoRoomPageProps {
  params: Promise<{ locale: string; code: string }>;
}

export default async function BingoRoomPage({ params }: BingoRoomPageProps) {
  const { locale, code } = await params;
  const upperCode = code.toUpperCase();
  const t = await getTranslations("games.bingo");

  return (
    <AppPage
      up={{ href: `/${locale}/games/bingo`, label: t("title") }}
      title={t("title")}
      sub={upperCode}
    >
      <BingoRoom locale={locale} code={upperCode} />
    </AppPage>
  );
}
