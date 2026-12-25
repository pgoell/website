import { BingoTvCode } from "@/components/bingo";

/** Where a television starts: it asks which room to show. */
export default async function BingoTvStartPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  return <BingoTvCode locale={(await params).locale} />;
}
