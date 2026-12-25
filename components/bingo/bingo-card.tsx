"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  CATEGORY,
  type Card,
  type Color,
  type Marks,
  SIZE,
} from "@/lib/bingo/types";
import { cn } from "@/lib/utils";
import { COLOR_CLASS } from "./colors";

interface BingoCardProps {
  card: Card;
  marks: Marks;
  activeColor: Color | null;
  canMark: boolean;
  disabled?: boolean;
  onMark: (cell: number) => void;
}

export function BingoCard({
  card,
  marks,
  activeColor,
  canMark,
  disabled = false,
  onMark,
}: BingoCardProps) {
  const t = useTranslations("games.bingo");

  const hint = !activeColor
    ? t("room.cardHintWait")
    : canMark
      ? t("room.cardHintCanMark")
      : t("room.cardHintMarked");

  return (
    <div className="w-full max-w-sm space-y-2.5">
      <div className="rounded-xl border border-border bg-card p-2.5 sm:p-3 shadow-md">
        <div
          className="grid gap-1.5"
          style={{ gridTemplateColumns: `repeat(${SIZE}, minmax(0, 1fr))` }}
        >
          {card.map((color, index) => {
            const marked = Boolean(marks[index]);
            const pressable =
              canMark && !disabled && !marked && activeColor === color;
            const categoryName = t(`categories.${CATEGORY[color]}`);

            return (
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed 5x5 grid positions
                key={index}
                type="button"
                disabled={!pressable}
                aria-pressed={marked}
                aria-label={
                  marked
                    ? t("room.squareLabel", { category: categoryName })
                    : t("room.squareUnmarkedLabel", { category: categoryName })
                }
                onClick={() => onMark(index)}
                className={cn(
                  "relative aspect-square rounded-md flex items-center justify-center border border-zinc-900/15 select-none transition-all",
                  COLOR_CLASS[color],
                  pressable &&
                    "cursor-pointer animate-pulse motion-reduce:animate-none ring-2 ring-foreground/85 ring-offset-2 ring-offset-card hover:scale-[1.03] active:scale-95",
                  !pressable && "cursor-default",
                  marked && "brightness-90",
                  !pressable && !marked && activeColor && "opacity-65",
                )}
              >
                {marked && (
                  <X
                    aria-hidden="true"
                    className="size-[62%] text-zinc-950/85 stroke-[3.25]"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-center text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
