import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import type { ReportBook } from "@nevidimka/db";
import { ApiError, apiFetch } from "@/lib/apiClient";
import { LoadState } from "@/components/ui";
import { link, quiet, type RoomProps } from "./controls";
import { bounds, isoDay, monthStart, shift, weekStart, type Span } from "./period";
import { ReportFeed, type Save } from "./ReportFeed";
import { ReportTotals, shortDate } from "./ReportTotals";

const endpoint = "/api/circles/reports";
const modes = { day: "День", week: "Неделя", month: "Месяц" };

function Calendar({ day, book, select }: { day: string; book: ReportBook; select: (date: string) => void }) {
  const first = monthStart(day);
  const start = weekStart(first);
  const last = shift(monthStart(shift(first,32)),-1);
  const cells = 7 * Math.ceil(((Date.parse(last)-Date.parse(start))/86400000+1)/7);
  return <div>
    <div className="grid grid-cols-7 gap-y-0.5 text-center">
      {["Пн","Вт","Ср","Чт","Пт","Сб","Вс"].map(label => <span key={label} className={quiet}>{label}</span>)}
      {Array.from({ length:cells },(_,i) => {
        const date = shift(start,i);
        if (date < first || date > last) return <span key={date} />;
        const rows = book.days.filter(r => r.day === date);
        const posts = rows.filter(r => r.posted).length;
        const steps = rows.reduce((sum,r) => sum+r.steps,0);
        return <button key={date} onClick={() => select(date)} disabled={date > book.today}
          className="flex min-h-10 flex-col items-center justify-center rounded-sm border border-transparent text-sm aria-pressed:border-brass aria-pressed:bg-panel-raised disabled:opacity-30"
          aria-pressed={date === day} aria-label={shortDate(date) + ", шагов " + steps + ", отчётов " + posts}>
          {Number(date.slice(-2))}
          <span className="mt-1 flex h-1.5 gap-1">
            {!!steps && <span className="size-1.5 rounded-full bg-brass" />}
            {!!posts && <span className="size-1.5 rounded-full bg-ink" />}
          </span>
        </button>;
      })}
    </div>
    <div className="mt-3 flex items-center justify-center gap-2 text-xs text-ink-dim">
      <span className="size-1.5 rounded-full bg-brass" />Шаги<span className="ml-3 size-1.5 rounded-full bg-ink" />Отчёты
    </div>
  </div>;
}

export function Reports({ room, me, reload }: Pick<RoomProps,"room"|"me"> & { reload: () => Promise<boolean> }) {
  const [day, setDay] = useState(() => isoDay(new Date()));
  const [mode,setMode] = useState<"day" | Span>("day");
  const [loaded,setLoaded] = useState<{ day: string; book: ReportBook }>();
  const [error,setError] = useState("");
  const [saving,setSaving] = useState(false);
  const [notice,setNotice] = useState("");
  const seq = useRef(0);
  const writing = useRef(false);
  const roomId = room.id;
  const book = loaded?.day === day ? loaded.book : undefined;
  const refresh = useCallback(async () => {
    if (writing.current) return;
    const turn = ++seq.current;
    try {
      const result = await apiFetch<ReportBook>(endpoint + "?roomId=" + roomId + "&day=" + day, { cache:"no-store" });
      if (turn === seq.current) { setLoaded({ day,book:result }); setError(""); }
    } catch (e) {
      if (turn !== seq.current) return;
      if (e instanceof ApiError && [401,404].includes(e.status)) setLoaded(undefined);
      setError(e instanceof ApiError ? e.message : "Не удалось загрузить отчёты. Проверь соединение.");
    }
  }, [day,roomId]);
  // The room's own timer refreshes the roster every 30s and on visibility.
  useEffect(() => { void refresh(); return () => { seq.current++; }; },[room,refresh]);

  const save: Save = async body => {
    if (writing.current) return false;
    writing.current = true; seq.current++;
    setSaving(true); setError(""); setNotice("");
    try {
      if (body instanceof FormData) {
        const res = await fetch(endpoint,{ method:"POST",body,cache:"no-store" });
        if (!res.ok) throw new ApiError((await res.json().catch(() => null))?.message ?? "Проверь размер вложения.",res.status);
        setNotice("Отчёт опубликован в комнате.");
      } else {
        await apiFetch(endpoint,{ method:"POST",body:JSON.stringify(body) });
        if (body.action === "withdraw") setNotice("Отчёт удалён.");
      }
      writing.current = false;
      await refresh();
      return true;
    } catch (e) {
      if (e instanceof ApiError && [401,404].includes(e.status)) setLoaded(undefined);
      setError(e instanceof ApiError ? e.message : "Связь прервалась. Проверь отчёты перед повтором.");
      return false;
    } finally { writing.current = false; setSaving(false); }
  };
  function select(date: string) {
    setDay(date); setNotice(""); setError("");
  }
  if (!book) return <LoadState state={error ? "error" : "loading"} error={error} onRetry={refresh} />;
  const range = bounds(day,mode === "week" ? "week" : "month",book.today);
  const month = new Date(day).toLocaleDateString("ru-RU",{ month:"long",year:"numeric",timeZone:"UTC" });
  const next = mode === "week" ? shift(range.start,7) : monthStart(shift(range.start,32));
  return <fieldset disabled={saving} className="min-w-0 space-y-4" aria-busy={saving}>
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-medium">Отчётность</h2>
      <button className={link} onClick={() => select(book.today)}>Сегодня</button>
      <button className="flex size-11 items-center justify-center text-ink-dim" aria-label="Обновить отчёты" onClick={reload}>
        <RefreshCw size={15} />
      </button>
    </div>
    <div className="grid grid-cols-3 rounded-md bg-panel p-1">
      {(Object.keys(modes) as (keyof typeof modes)[]).map(k => <button key={k} aria-pressed={mode === k}
        onClick={() => { setMode(k); setNotice(""); setError(""); }}
        className="min-h-10 rounded-sm text-sm text-ink-dim aria-pressed:bg-panel-raised aria-pressed:text-ink">
        {modes[k]}
      </button>)}
    </div>
    <div className="flex items-center justify-between text-sm">
      <button className="flex size-11 items-center justify-center disabled:opacity-30" aria-label="Предыдущий период"
        disabled={range.start <= "2000-01-01"} onClick={() => select(shift(range.start,-1))}><ChevronLeft size={18} /></button>
      <span className="capitalize">{mode === "week" ? shortDate(range.start) + " – " + shortDate(range.end) + " " + range.end.slice(0,4) : month}</span>
      <button className="flex size-11 items-center justify-center disabled:opacity-30" aria-label="Следующий период"
        disabled={next > book.today} onClick={() => select(next)}><ChevronRight size={18} /></button>
    </div>
    {error && <div role="alert" className="sticky top-2 z-10 rounded-md border border-warn bg-panel p-3 text-sm">
      {error} <button onClick={reload} className={link}>Обновить</button>
    </div>}
    {notice && <p role="status" className="text-sm text-brass">{notice}</p>}
    {mode === "day" ? <>
      <Calendar day={day} book={book} select={select} />
      <h3 className="border-t border-line pt-4 font-medium">{shortDate(day)} · UTC</h3>
      <ReportFeed key={day} roomId={roomId} members={room.members} me={me} day={day} book={book} save={save} />
    </> : <ReportTotals key={mode+day} day={day} period={mode} roomId={roomId} members={room.members} book={book}
      openDay={date => { select(date); setMode("day"); }} />}
    <p className={quiet}>Границы дня указаны по UTC. Шаги до запуска календаря остались в заданиях без дат.</p>
  </fieldset>;
}
