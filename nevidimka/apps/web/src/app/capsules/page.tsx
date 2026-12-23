"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ChevronRight, Ghost, LockKeyhole, Mail, MailOpen, RefreshCw } from "lucide-react";
import { EmptyState, LoadState } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/apiClient";
import { useLoad } from "@/lib/useLoad";
import { Composer } from "./Composer";
import { Reader } from "./Reader";
import { type Envelope, type Inbox, type Reading, dateLabel } from "./types";

export default function CapsulesPage() {
  const { data, state, error, reload } = useLoad(() => apiFetch<Inbox>("/api/capsules", { cache: "no-store" }));
  const [reading, setReading] = useState<Reading>();
  const [opening, setOpening] = useState("");
  const [issue, setIssue] = useState("");

  useEffect(() => {
    function refresh() { if (!document.hidden) void reload(); }
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(timer);
    };
  }, [reload]);

  async function open(item: Envelope) {
    setOpening(item.id);
    setIssue("");
    try {
      const result = await apiFetch<Reading>("/api/capsules/" + item.id + "/open", { method: "POST" });
      setReading(result);
      window.scrollTo(0, 0);
      void reload();
    } catch (err) {
      setIssue(err instanceof ApiError ? err.message : "Не удалось открыть капсулу. Проверьте связь.");
    } finally {
      setOpening("");
    }
  }

  const ready = data?.items.filter(item => item.ready && !item.opened) ?? [];
  const locked = data?.items.filter(item => !item.ready).reverse() ?? [];
  const archive = data?.items.filter(item => item.opened) ?? [];

  function row(item: Envelope) {
    const Icon = !item.ready ? LockKeyhole : item.opened ? MailOpen : Mail;
    return (
      <li key={item.id}>
        <button disabled={!item.ready || !!opening} onClick={() => open(item)}
          className="flex min-h-16 w-full items-center gap-3 py-3 text-left">
          <Icon size={19} aria-hidden="true" className={item.ready ? "shrink-0 text-brass" : "shrink-0 text-ink-dim"} />
          <span className="min-w-0 flex-1 text-sm">
            {item.ready ? "От " + dateLabel(item.createdAt, item.timezone) : dateLabel(item.deliverAt, item.timezone, true)}
            <span className="mt-1 block text-xs text-ink-dim">
              {item.ready ? (opening === item.id ? "Открываю…" : item.opened ? "Прочитать ещё раз" : "Открыть капсулу")
                : "Запечатано · " + item.timezone}
            </span>
          </span>
          {item.ready && <ChevronRight size={17} aria-hidden="true" className="text-brass" />}
        </button>
      </li>
    );
  }

  return (
    <div className="px-5 pb-6 pt-3">
      {reading && <Reader capsule={reading} onClose={() => { setReading(undefined); window.scrollTo(0, 0); }} />}
      <div hidden={!!reading}>
        <div className="flex items-center justify-between">
          <Link href="/today" className="flex min-h-11 items-center gap-2 text-sm text-ink-dim">
            <ArrowLeft size={16} /> Сегодня
          </Link>
          <button className="flex size-11 items-center justify-end text-ink-dim" onClick={() => void reload()}
            aria-label="Обновить капсулы"><RefreshCw size={16} /></button>
        </div>
        <header className="mb-5 mt-2 flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-medium tracking-tight">Капсулы времени</h1>
            <p className="mt-1 text-sm leading-5 text-ink-dim">
              {ready.length ? "Я принёс тебе послание из прошлого." : "В назначенный день я верну тебе послание и напомню о нём в Telegram."}
            </p>
          </div>
          <div className="relative mr-1 shrink-0 -rotate-6 rounded-sm border border-dashed border-brass/60 p-2 text-brass" aria-hidden="true">
            <Ghost size={36} strokeWidth={1.4} />
            <Mail size={20} className="absolute -bottom-1 -right-2 rotate-12 bg-base" />
          </div>
        </header>
        <LoadState state={state} error={error} onRetry={reload} />
        {issue && <p role="alert" className="mb-4 text-sm text-brass">{issue}</p>}
        {data && (
          <div className="space-y-6">
            {ready.length > 0 && (
              <section className="rounded-md border border-brass/40 bg-brass/5 px-4 pt-3">
                <h2 className="text-sm font-medium text-brass">Можно открыть · {ready.length}</h2>
                <ul className="divide-y">{ready.map(row)}</ul>
              </section>
            )}
            <Composer choices={data.choices} onSealed={() => void reload()} />
            {!data.items.length && <EmptyState title="Здесь появятся твои капсулы" hint="Содержимое будет видно только тебе и только с даты доставки." />}
            {locked.length > 0 && (
              <section>
                <h2 className="border-b pb-2 font-medium">В пути · {locked.length}</h2>
                <ul className="divide-y">{locked.map(row)}</ul>
              </section>
            )}
            {archive.length > 0 && (
              <section>
                <h2 className="border-b pb-2 font-medium">Открытые · {archive.length}</h2>
                <ul className="divide-y">{archive.map(row)}</ul>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
