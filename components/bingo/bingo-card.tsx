"use client";

import { useTranslations } from "next-intl";
import { CATEGORY, type Card, type Color, type Marks } from "@/lib/bingo/types";
import s from "./bingo.module.css";

/**
 * A player's card. While a colour is up, its free squares can be pressed and
 * the other colours step back.
 */
export function BingoCard({
  card,
  marks,
  active,
  canMark,
  onMark,
}: {
  card: Card;
  marks: Marks;
  /** The colour of the spin, once the dial rests. */
  active: Color | null;
  canMark: boolean;
  onMark: (cell: number) => void;
}) {
  const t = useTranslations("games.bingo");
  return (
    <div className={s.card}>
      {card.map((color, cell) => {
        const marked = Boolean(marks[cell]);
        const open = canMark && !marked && active === color;
        const category = t(`categories.${CATEGORY[color]}`);
        return (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: the squares never move
            key={cell}
            type="button"
            className={s.sq}
            data-color={color}
            data-marked={marked || undefined}
            data-open={open || undefined}
            data-dim={(canMark && active && !open && !marked) || undefined}
            disabled={!open}
            aria-pressed={marked}
            aria-label={
              marked ? t("room.squareMarked", { category }) : category
            }
            onClick={() => onMark(cell)}
          />
        );
      })}
    </div>
  );
}
