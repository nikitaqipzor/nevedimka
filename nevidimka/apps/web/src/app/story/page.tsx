"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { EmptyState, GhostButton, LoadState, Panel, PrimaryButton } from "@/components/ui";
import { apiFetch } from "@/lib/apiClient";
import { classifyLoadError } from "@/lib/useLoad";
import type { StoryBook } from "../api/story/book";
import { DiaryMedia, EntryForm } from "./EntryForm";
import { Film, SocialDraft } from "./Film";
import { StorySchedule } from "./StorySchedule";

const sections = [
  ["day", "Итоги дня"], ["week", "Неделя"], ["comparison", "Было — стало"],
  ["goal", "Путь к цели"], ["month", "Ролик месяца"], ["documentary", "180 дней"],
] as const;
type Section = typeof sections[number][0];
const labels = { task: "Задача", entry: "Моя запись", plan: "Дневной план", report: "Отчёт" };
const date = (d: string) => d.split("-").reverse().join(".");
const asset = (id: string) => "/api/story/media/" + id + "?source=entry";

function Report({ book, section, selectMission }: {
  book: StoryBook; section: Exclude<Section, "month" | "documentary">; selectMission: (id: string) => void;
}) {
  const { day, goal, week, comparison } = book;
  if (section === "comparison") {
    if (!comparison.length) return <EmptyState title="Нужны два разных дня" hint="Добавьте ещё один день за последние 180 дней, чтобы увидеть перемены." />;
    const text = comparison.map((m, i) => `${i ? "Стало" : "Было"} · ${date(m.day)}\n${m.text}\n${m.facts}`).join("\n\n");
    return <>
      <Panel className="space-y-4">
        <h2 className="text-lg font-medium">Первый и последний день</h2>
        {comparison.map((m, i) => <div key={m.day} className="border-l-2 border-brass pl-4">
          <h3 className="mb-2 font-mono text-xs uppercase text-brass">{i ? "Стало" : "Было"} · {date(m.day)}</h3>
          {m.photo && <DiaryMedia mime="image/jpeg" url={asset(m.photo)} />}
          <p className="mt-2 leading-relaxed">{m.text}</p>
          <p className="mt-2 text-xs text-ink-dim">{m.facts}</p>
        </div>)}
        <p className="text-xs text-ink-dim">По записям и задачам за последние 180 дней.</p>
      </Panel>
      <SocialDraft text={text} />
    </>;
  }

  const summary = section === "goal" ? goal : section === "week" ? week : day;
  if (!summary) return <EmptyState title="Целей пока нет" hint="Добавьте цель в разделе «Путь». Сюда попадут связанные с ней задачи, этапы и записи." />;
  const heading = section === "goal" ? goal!.title : section === "week" ? "Отчёт за неделю" : "Итоги дня";
  const range = section === "day" ? date(book.end)
    : date(section === "week" ? book.weekStart : book.start) + " — " + date(book.end);
  const facts = [
    summary.tasks && `Выполнено задач — ${summary.done} из ${summary.tasks}`,
    summary.entries && `Записей — ${summary.entries}`,
  ].filter(Boolean).join(" · ");
  const milestones = section === "goal" && goal ? goal.milestones : [];
  const title = section === "goal" && goal ? heading + " · " + goal.state : heading;
  const moments = summary.moments;
  const excerpt = (text: string, size: number) => text.length > size ? text.slice(0, size - 1).trimEnd() + "…" : text;
  const journey = moments.length > 1
    ? ["Начало · " + excerpt(moments[0].text, 130), "Сейчас · " + excerpt(moments[moments.length - 1].text, 130)]
    : [moments[0]?.text];
  const draft = [excerpt(title, 70), range, facts, ...journey, milestones.length && "Последний этап · " + milestones.at(-1)]
    .filter(Boolean).join("\n");

  return <>
    {section === "goal" && goal && <select aria-label="Моя цель" value={goal.id}
      className="w-full rounded-sm border border-line bg-panel p-3 text-sm" onChange={e => selectMission(e.target.value)}>
      {book.missions.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
    </select>}
    <Panel>
      <div className="font-mono text-xs text-brass">{range}</div>
      <h2 className="mt-1.5 text-xl font-semibold tracking-tight">{heading}</h2>
      {section === "goal" && goal && <p className="mt-2 text-sm text-brass">{goal.state} · Текущий статус</p>}
      {facts && <p className="mt-2 text-sm text-ink-dim">{facts}</p>}
      {summary.days === 0 && <p className="mt-3 text-sm leading-relaxed text-ink-dim">
        {section === "goal" ? "У этой цели пока нет записей за период. Свяжите с ней запись при сохранении."
          : "Пока нет записей или задач. Сохраните мысль, фото, видео или голос."}
      </p>}
      {section === "day" && <div className="mt-3 divide-y divide-line">
        {day.items.map(i => <article key={i.id} className="space-y-2 py-3 last:pb-0">
          <div className="font-mono text-xs text-ink-dim">{labels[i.source]}</div>
          {i.source === "entry" && i.mime && <DiaryMedia mime={i.mime} url={asset(i.id)} />}
          <p className="whitespace-pre-line text-sm leading-relaxed">{i.display}</p>
        </article>)}
      </div>}
      {section !== "day" && <ol className="mt-4 border-l border-line pl-4">
        {summary.moments.map(m => <li className="relative pb-4 last:pb-0" key={m.day}>
          <span className="absolute -left-[19.5px] top-1 h-1.5 w-1.5 rounded-full bg-brass" />
          <div className="font-mono text-xs text-ink-dim">{date(m.day)}</div>
          <p className="mt-1 text-sm leading-relaxed">{m.text}</p>
          <p className="mt-1 text-xs text-ink-dim">{m.facts}</p>
        </li>)}
      </ol>}
      {milestones.length > 0 && <div className="mt-4 border-t border-line pt-3">
        <h3 className="mb-2 text-sm text-brass">Пройденные этапы</h3>
        {milestones.map((m, index) => <p key={index} className="text-sm leading-relaxed">✓ {m}</p>)}
      </div>}
    </Panel>
    {(summary.days > 0 || milestones.length > 0) && <SocialDraft key={draft} text={draft} />}
  </>;
}

export default function StoryPage() {
  const [section, setSection] = useState<Section>("day");
  const [entry, setEntry] = useState(false);
  const [saved, setSaved] = useState<string | false>(false);
  const [end, setEnd] = useState("");
  const [mission, setMission] = useState("");
  const [book, setBook] = useState<StoryBook>();
  const [failure, setFailure] = useState<ReturnType<typeof classifyLoadError>>();
  const [revision, setRevision] = useState(0);
  const reload = () => setRevision(n => n + 1);

  useEffect(() => {
    const abort = new AbortController();
    const params = new URLSearchParams();
    if (end) params.set("date", end);
    if (mission) params.set("mission", mission);
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const next = await apiFetch<StoryBook>("/api/story?" + params, { signal: abort.signal, cache: "no-store" });
        if (abort.signal.aborted) return;
        setBook(next);
        setFailure(undefined);
        if (next.active) timer = setTimeout(load, 4500);
      } catch (err) {
        if (!abort.signal.aborted) setFailure(classifyLoadError(err, navigator.onLine));
      }
    }
    void load();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [end, mission, revision]);

  function changeDate(value: string) {
    if (!value || entry || value === book?.end) return;
    setSaved(false);
    setEnd(value);
  }

  const pending = !book || (!!end && end !== book.end) || (!!mission && mission !== book.goal?.id);
  return <div className="space-y-4 px-4 pb-6 pt-5 [overflow-wrap:anywhere]">
    <Link href="/journal" className="inline-flex items-center gap-1 text-sm text-ink-dim"><ArrowLeft size={15} />Дневник</Link>
    <div className="flex items-center justify-between gap-2">
      <h1 className="text-2xl font-semibold tracking-tight">Моя история</h1>
      {!entry && <PrimaryButton disabled={pending} className="flex items-center gap-1"
        onClick={() => { setEnd(book!.end); setSaved(false); setSection("day"); setEntry(true); }}><Plus size={16} />Запись</PrimaryButton>}
    </div>
    {failure && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm text-brass">
      {failure.error}
      <GhostButton onClick={() => { setFailure(undefined); setMission(""); setEnd(book?.end ?? ""); reload(); }}>Повторить</GhostButton>
    </div>}
    {!failure && pending && <LoadState state="loading" />}
    {book && !pending && <>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <label htmlFor="story-date" className="text-sm text-ink-dim">{section === "day" ? "Дата записи" : "Период по"}</label>
        <input id="story-date" type="date" value={book.end} disabled={entry} min="1900-01-01" max={book.today}
          className="min-w-0 rounded-sm border border-line bg-panel px-2 py-2 font-mono text-sm"
          onChange={e => changeDate(e.target.value)} />
      </div>
      {entry ? <EntryForm book={book} onClose={() => setEntry(false)}
        onSaved={notice => { setEntry(false); setSaved("Запись сохранена. " + notice); reload(); }} /> : <>
        <div className="grid grid-cols-7 gap-1" aria-label="Последние семь дней">
          {Array.from({ length: 7 }, (_, i) => {
            const d = new Date(book.end);
            d.setUTCDate(d.getUTCDate() - 6 + i);
            const key = d.toISOString().slice(0, 10);
            const active = key === book.end;
            return <button key={key} aria-label={date(key)} aria-pressed={active} disabled={key < "1900-01-01"}
              onClick={() => changeDate(key)} className={`flex flex-col items-center gap-1 rounded-sm py-2 font-mono
              ${active ? "bg-brass text-base" : "bg-panel text-ink"}`}>
              <span className="text-[11px] uppercase">{d.toLocaleDateString("ru-RU", { weekday: "short", timeZone: "UTC" })}</span>
              <span className="text-sm">{key.slice(-2)}</span>
              <span className={`h-1 w-3 rounded-full ${!book.days.includes(key) ? "bg-transparent" : active ? "bg-base" : "bg-brass"}`} />
            </button>;
          })}
        </div>
        {book.end !== book.today && <button className="text-sm text-brass" onClick={() => changeDate(book.today)}>Вернуться к сегодняшнему дню</button>}
        <div className="grid grid-cols-3 gap-1.5">
          {sections.map(([key, text]) => <button key={key} aria-pressed={section === key}
            className={`min-h-11 rounded-sm border px-1 text-[13px] ${section === key ? "border-brass bg-brass/10 text-brass" : "border-line text-ink-dim"}`}
            onClick={() => { setSection(key); setSaved(false); }}>{text}</button>)}
        </div>
      </>}
      {!entry && <StorySchedule />}
      {saved && <p role="status" className="text-sm text-brass">{saved}</p>}
      {section === "month" || section === "documentary"
        ? <Film key={book[section].fingerprint + book[section].job?.id} book={book} kind={section} reload={reload} />
        : <Report key={section} book={book} section={section} selectMission={setMission} />}
    </>}
  </div>;
}
