import { BingoTv } from "@/components/bingo";

/** The room on a television: everyone's progress, to look at from the sofa. */
export default async function BingoTvPage({
  params,
}: {
  params: Promise<{ locale: string; code: string }>;
}) {
  const { locale, code } = await params;
  return <BingoTv locale={locale} code={code.toUpperCase()} />;
}
