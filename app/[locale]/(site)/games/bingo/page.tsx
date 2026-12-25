import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { BingoHome } from "@/components/bingo";
import { AppPage } from "@/components/site/app-page";
import { readSession, SESSION_COOKIE } from "@/lib/trips/auth";

interface BingoPageProps {
  params: Promise<{ locale: string }>;
}

export default async function BingoPage({ params }: BingoPageProps) {
  const { locale } = await params;
  const t = await getTranslations("games");
  const session = await readSession(
    (await cookies()).get(SESSION_COOKIE)?.value,
  );

  return (
    <AppPage
      up={{ href: `/${locale}`, label: t("bingo.up") }}
      title={t("bingo.title")}
      sub={t("bingo.description")}
      lede={t("bingo.instructions")}
    >
      <BingoHome locale={locale} host={session?.name ?? null} />
    </AppPage>
  );
}
