"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { FullScreenMessage } from "./FullScreenMessage";

interface AuthState {
  status: "loading" | "ready" | "error" | "pair";
  pilot?: boolean;
  error?: string;
}

const AuthContext = createContext<AuthState>({ status: "loading" });

export function useAuthStatus(): AuthState {
  return useContext(AuthContext);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });
  const [challenge, setChallenge] = useState<{code?: string}>({});

  useEffect(() => {
    let cancelled = false;

    async function run() {
      try {
        const tg = window.Telegram?.WebApp;
        tg?.ready();
        tg?.expand();
        // Best-effort — older Telegram clients may not support these calls.
        try {
          tg?.setBackgroundColor?.("#111316");
          tg?.setHeaderColor?.("#111316");
        } catch {
          /* non-fatal */
        }

        const res = await fetch("/api/auth/miniapp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ initData: tg?.initData ?? "", code: challenge.code }),
        });
        const data = await res.json().catch(() => ({}));
        if (data.code === "REEL_PAIR") {
          if (!cancelled) setState({ status: "pair", error: challenge.code ? "Код не подошёл или истёк. Получи новый на ПК." : undefined });
          return;
        }
        if (!res.ok) {
          throw new Error(data.message ?? "Не удалось подключиться");
        }
        if (!cancelled) setState({ status: "ready", pilot: data.pilot === true });
      } catch (err) {
        if (!cancelled) setState({ status: "error", error: (err as Error).message });
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [challenge]);

  if (state.status === "pair") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-5 px-6 py-12">
        <p className="font-mono text-xs uppercase tracking-widest text-brass">Невидимка · Студия</p>
        <h1 className="text-3xl font-semibold">Твой первый Reels</h1>
        <p className="text-sm leading-6 text-ink-dim">На компьютере нажми «Получить код». Введи здесь 12 цифр. Код сработает один раз в течение 10 минут.</p>
        <form className="space-y-4" onSubmit={e => {
          e.preventDefault();
          const code = String(new FormData(e.currentTarget).get("code") || "").replace(/\s/g,"");
          setState({status:"loading"});
          setChallenge({code});
        }}>
          <input name="code" aria-label="Одноразовый код" type="text" inputMode="numeric" autoComplete="one-time-code"
            required pattern="[0-9 ]{12,14}" maxLength={14} placeholder="0000 0000 0000"
            className="w-full rounded-md border border-line bg-panel p-4 text-center font-mono text-xl tracking-widest" />
          {state.error && <p role="alert" className="text-sm text-orange-300">{state.error}</p>}
          <button className="w-full rounded-md bg-brass p-3 font-medium text-black">Открыть студию</button>
        </form>
        <p className="text-xs leading-5 text-ink-dim">Закрытый тест. Файлы обрабатываются на твоём компьютере. Сохрани результат в течение 24 часов.</p>
      </main>
    );
  }
  if (state.status === "loading") {
    return <FullScreenMessage eyebrow="Невидимка" title="Подключение…" />;
  }
  if (state.status === "error") {
    return (
      <FullScreenMessage
        eyebrow="Невидимка"
        title="Не удалось подключиться"
        subtitle={state.error}
      />
    );
  }
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}
