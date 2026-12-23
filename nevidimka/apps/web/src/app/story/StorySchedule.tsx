"use client";

import { useEffect, useState } from "react";
import { Clapperboard } from "lucide-react";
import type { readStorySchedule } from "@nevidimka/db";
import { apiFetch } from "@/lib/apiClient";
import { GhostButton } from "@/components/ui";

type Calendar = Awaited<ReturnType<typeof readStorySchedule>>;
const endpoint = "/api/story/schedule";
const date = (day: string) => day.split("-").reverse().join(".");

export function StorySchedule() {
  const [calendar, setCalendar] = useState<Calendar>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [video, setVideo] = useState("");
  const pending = calendar?.archive.some(film => ["queued", "rendering"].includes(film.status));

  useEffect(() => {
    if (!open || busy) return;
    const controller = new AbortController();
    async function load() {
      try {
        const result = await apiFetch<Calendar>(endpoint, { cache: "no-store", signal: controller.signal });
        if (!controller.signal.aborted) {
          setCalendar(result);
          setError(false);
        }
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    const timer = pending ? setInterval(load, 8000) : undefined;
    return () => { controller.abort(); clearInterval(timer); };
  }, [open, busy, pending]);

  async function toggle() {
    if (busy || !calendar) return;
    setBusy(true);
    setError(false);
    try {
      setCalendar(await apiFetch<Calendar>(endpoint, {
        method: "POST", body: JSON.stringify({ enabled: !calendar.schedule }),
      }));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="my-4 rounded-md border border-line bg-panel">
      <button type="button" aria-expanded={open} className="flex min-h-12 w-full items-center gap-2 px-3 text-left text-sm"
        onClick={() => { setVideo(""); setOpen(!open); }}>
        <Clapperboard aria-hidden="true" size={18} className="text-brass" />
        Автомонтаж и архив фильмов
        <span className="ml-auto text-brass" aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
      {open && <div className="space-y-3 px-3 pb-3 text-sm">
        <p className="text-xs leading-relaxed text-ink-dim">
          В конце месяца Невидимка соберёт ролик, а каждые 180 дней — до трёх фильмов по темам дневника.
          Обработка локальная. Для сцен без фото возможны ИИ-иллюстрации. Публикация всегда вручную.
        </p>
        {error && <p role="alert">Не удалось проверить расписание. Закрой раздел и открой снова.</p>}
        {!calendar && !error && <p role="status">Проверяю расписание…</p>}
        {calendar && <>
          {calendar.schedule && <p role="status" className="text-xs leading-relaxed">
            Следующий ролик — {date(calendar.schedule.month)}, фильм за 180 дней — {date(calendar.schedule.documentary)}.
            Монтаж начнётся после 21:00 по твоему времени, если за период есть материалы.
          </p>}
          <GhostButton className="w-full" onClick={toggle} disabled={busy || error}>
            {calendar.schedule ? "Выключить автомонтаж" : "Включить автомонтаж"}
          </GhostButton>
          {!!calendar.archive.length && <h3 className="pt-1 font-medium">Последние фильмы</h3>}
          {calendar.archive.map(film => {
            const url = "/api/story/media/" + film.id + "?source=export";
            return <div key={film.id} className="space-y-2 border-t border-line pt-2">
              <div className="flex items-center justify-between gap-2">
                <span className="break-words">{film.title || (film.kind === "month" ? "Месяц" : "180 дней")} · {date(film.end)}</span>
                {film.status === "ready"
                  ? <button className="min-h-10 text-brass" onClick={() => setVideo(video === url ? "" : url)}>
                      {video === url ? "Скрыть" : "Смотреть"}
                    </button>
                  : <span className="text-xs">{film.status === "failed" ? "Сбой монтажа" : "В работе"}</span>}
              </div>
              {video === url && <>
                {!!film.skipped && <p className="text-xs">Пропущено вложений — {film.skipped}</p>}
                <video src={url} controls playsInline className="max-h-80 w-full" />
                <a className="inline-block py-2 text-brass" href={url} download={film.kind+"-"+film.end+".mp4"}>Скачать MP4</a>
              </>}
            </div>;
          })}
        </>}
      </div>}
    </section>
  );
}
