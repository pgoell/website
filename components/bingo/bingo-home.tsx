"use client";

import { ArrowRight, Plus } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  createRoom,
  joinRoom,
  loadPlayerName,
  normalizeCode,
  savePlayerId,
  savePlayerName,
} from "@/lib/bingo/client";
import { CODE_LENGTH, NAME_MAX } from "@/lib/bingo/types";

interface BingoHomeProps {
  locale: string;
  canHost: boolean;
}

export function BingoHome({ locale, canHost }: BingoHomeProps) {
  const t = useTranslations("games.bingo.home");
  const router = useRouter();
  const pathname = usePathname();

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setName(loadPlayerName());
  }, []);

  const canJoin =
    code.length === CODE_LENGTH && name.trim().length > 0 && !submitting;

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    if (!canJoin) return;
    setSubmitting(true);
    setError(null);
    try {
      const trimmed = name.trim();
      const { playerId } = await joinRoom(code, trimmed);
      savePlayerId(code, playerId);
      savePlayerName(trimmed);
      router.push(`/${locale}/games/bingo/${code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to join");
      setSubmitting(false);
    }
  };

  const handleCreate = async () => {
    setCreating(true);
    setError(null);
    try {
      const { code: newCode } = await createRoom();
      router.push(`/${locale}/games/bingo/${newCode.toUpperCase()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create room");
      setCreating(false);
    }
  };

  const currentPath = pathname || `/${locale}/games/bingo`;

  return (
    <div className="w-full max-w-sm space-y-6">
      <form
        onSubmit={handleJoin}
        className="rounded-xl border border-border bg-card p-5 shadow-md space-y-4"
      >
        <h2 className="text-base font-bold text-card-foreground">
          {t("joinTitle")}
        </h2>

        <div className="space-y-1.5">
          <label
            htmlFor="bingo-code"
            className="block text-xs font-medium uppercase tracking-wider text-muted-foreground"
          >
            {t("codeLabel")}
          </label>
          <input
            id="bingo-code"
            type="text"
            value={code}
            onChange={(e) => setCode(normalizeCode(e.target.value))}
            placeholder={t("codePlaceholder")}
            maxLength={CODE_LENGTH}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            className="w-full rounded-md border border-input bg-background px-3 py-2.5 text-center font-mono text-xl font-bold uppercase tracking-[0.3em] text-foreground placeholder:text-muted-foreground/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="bingo-name"
            className="block text-xs font-medium uppercase tracking-wider text-muted-foreground"
          >
            {t("nameLabel")}
          </label>
          <input
            id="bingo-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, NAME_MAX))}
            placeholder={t("namePlaceholder")}
            maxLength={NAME_MAX}
            autoComplete="nickname"
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <Button type="submit" size="lg" className="w-full" disabled={!canJoin}>
          {t("join")}
          <ArrowRight className="size-4" />
        </Button>
      </form>

      <div className="flex items-center gap-3 text-xs uppercase tracking-wider text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        <span>{t("or")}</span>
        <span className="h-px flex-1 bg-border" />
      </div>

      {canHost ? (
        <div className="rounded-xl border border-border bg-card p-5 shadow-md space-y-3">
          <h2 className="text-base font-bold text-card-foreground">
            {t("hostTitle")}
          </h2>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            className="w-full"
            onClick={handleCreate}
            disabled={creating}
          >
            <Plus className="size-4" />
            {creating ? t("creating") : t("startGame")}
          </Button>
        </div>
      ) : (
        <div className="text-center">
          <a
            href={`/auth/login?next=${encodeURIComponent(currentPath)}`}
            className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground transition-colors"
          >
            {t("signInToHost")}
          </a>
        </div>
      )}
    </div>
  );
}
