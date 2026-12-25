"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import {
  BingoApiError,
  createRoom,
  joinRoom,
  loadPlayerId,
  loadPlayerName,
  normalizeCode,
  savePlayerId,
  savePlayerName,
} from "@/lib/bingo/client";
import { CODE_LENGTH, NAME_MAX } from "@/lib/bingo/types";
import { signInHref, signOutAction } from "@/lib/trips/private";
import s from "./bingo.module.css";

/**
 * The way in: join a room with its code, or open one. Opening asks for the
 * Google sign-in the trips use; `host` is the name of whoever is signed in.
 */
export function BingoHome({
  locale,
  host,
}: {
  locale: string;
  host: string | null;
}) {
  const t = useTranslations("games.bingo");
  const router = useRouter();
  const here = `/${locale}/games/bingo`;
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"full" | "noRoom" | "failed" | null>(null);

  useEffect(() => setName(loadPlayerName()), []);

  const join = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // Someone coming back keeps the seat this browser already holds.
      if (!loadPlayerId(code)) {
        const { playerId } = await joinRoom(code, name.trim());
        savePlayerId(code, playerId);
        savePlayerName(name);
      }
      router.push(`${here}/${code}`);
    } catch (err) {
      const status = err instanceof BingoApiError ? err.status : 0;
      setError(status === 404 ? "noRoom" : status === 409 ? "full" : "failed");
      setBusy(false);
    }
  };

  const open = async () => {
    setBusy(true);
    setError(null);
    try {
      router.push(`${here}/${(await createRoom()).code}`);
    } catch {
      setError("failed");
      setBusy(false);
    }
  };

  return (
    <div className={s.game}>
      <form className={s.section} onSubmit={join}>
        <div className={s.head}>
          <h2>{t("home.joinTitle")}</h2>
        </div>
        <label className={s.field}>
          <span className={s.label}>{t("home.codeLabel")}</span>
          <input
            className={s.codeInput}
            value={code}
            onChange={(e) => setCode(normalizeCode(e.target.value))}
            placeholder="····"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
        <label className={s.field}>
          <span className={s.label}>{t("home.nameLabel")}</span>
          <input
            className={s.input}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("home.namePlaceholder")}
            maxLength={NAME_MAX}
            autoComplete="nickname"
          />
        </label>
        {error && <p className={s.error}>{t(`errors.${error}`)}</p>}
        <button
          type="submit"
          className={s.btn}
          disabled={busy || code.length !== CODE_LENGTH || !name.trim()}
        >
          {t("home.join")}
        </button>
      </form>

      <section className={s.section}>
        <div className={s.head}>
          <h2>{t("home.hostTitle")}</h2>
        </div>
        {host ? (
          <>
            <button
              type="button"
              className={s.btnQuiet}
              onClick={open}
              disabled={busy}
            >
              {t("home.open")}
            </button>
            <p className={s.note}>
              <a href={`${here}/songs`}>{t("library.link")}</a>
            </p>
            <form method="post" action={signOutAction()} className={s.note}>
              <input type="hidden" name="next" value={here} />
              {t("home.signedInAs", { name: host })} ·{" "}
              <button type="submit" className={s.linkButton}>
                {t("home.signOut")}
              </button>
            </form>
          </>
        ) : (
          <>
            <p className={s.note}>{t("home.hostNote")}</p>
            <a href={signInHref(here)} className={s.btnQuiet}>
              {t("home.signIn")}
            </a>
          </>
        )}
      </section>
    </div>
  );
}
