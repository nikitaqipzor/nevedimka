"use client";

import { useEffect, useRef, useState } from "react";
import { features } from "@/lib/features";
import Link from "next/link";
import type { MentorMessage } from "@nevidimka/shared-types";
import { apiFetch } from "@/lib/apiClient";
import { Eyebrow, PrimaryButton } from "@/components/ui";

export default function MentorPage() {
  const [messages, setMessages] = useState<MentorMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const [historyError, setHistoryError] = useState(false);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const topic = new URLSearchParams(window.location.search).get("lesson");
    if (features.education && topic) setInput("Объясни на примере тему «" + topic.slice(0,80) + "» и задай вопрос для самопроверки.");
    // The chat starts from an empty array, so a failure here doesn't hang
    // the screen — but it must not be an unhandled rejection either, and
    // the user should know the history isn't there rather than assume the
    // conversation is empty.
    apiFetch<{ messages: MentorMessage[]; aiConfigured: boolean }>("/api/mentor")
      .then((res) => {
        setAiConfigured(res.aiConfigured);
        setMessages(res.messages);
      })
      .catch(() => setHistoryError(true));
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function send() {
    const text = input.trim();
    if (!text || busy || aiConfigured === false) return;
    setInput("");
    setMessages((m) => [
      ...m,
      { id: `local-${Date.now()}`, userId: "", role: "user", content: text, createdAt: new Date().toISOString() },
    ]);
    setBusy(true);
    setFailed(false);
    try {
      const res = await apiFetch<{ reply: MentorMessage }>("/api/mentor", {
        method: "POST",
        body: JSON.stringify({ message: text }),
      });
      setMessages((m) => [...m, res.reply]);
    } catch {
      setMessages(m=>m.slice(0,-1));
      setInput(text);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-[calc(100dvh-5rem-env(safe-area-inset-bottom))] flex-col px-5 pt-6">
      <Eyebrow>AI-наставник</Eyebrow>
      {aiConfigured === false && (
        <div className="mt-4 rounded-md border border-line bg-panel p-4 text-sm text-ink-dim">
          <p>AI-наставник пока не подключён. План и отчёт можно вести вручную.</p>
          <Link href="/today" className="mt-2 inline-block text-brass">Открыть план дня →</Link>
        </div>
      )}

      <div className="mt-4 flex-1 space-y-3 overflow-y-auto pb-4">
        {!messages.length && aiConfigured && (
          <div className="text-sm text-ink-faint">
            Спроси про сегодняшний план, застревание на задаче или общий прогресс.
          </div>
        )}
        {historyError && (
          <div className="text-sm text-warn">
            Не удалось загрузить историю. Новые сообщения отправить можно.
          </div>
        )}
        {messages.map((m) => (
          <div
            key={m.id}
            className={`max-w-[85%] rounded-md px-3 py-2 text-sm leading-relaxed ${
              m.role === "user"
                ? "ml-auto bg-panel-raised text-ink"
                : "border border-line bg-panel text-ink"
            }`}
          >
            {m.content}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {failed && <p role="alert" className="text-sm text-warn">Не удалось получить ответ. Проверь историю перед повтором.</p>}
      {(aiConfigured || historyError) && <div className="flex gap-2 border-t border-line pb-4 pt-3">
        <input
          disabled={busy}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") send();
          }}
          placeholder="Сообщение…"
          className="flex-1 rounded-sm border border-line bg-panel-raised px-3 py-2.5 text-sm text-ink placeholder:text-ink-faint"
        />
        <PrimaryButton disabled={busy} onClick={send}>
          →
        </PrimaryButton>
      </div>}
    </div>
  );
}
