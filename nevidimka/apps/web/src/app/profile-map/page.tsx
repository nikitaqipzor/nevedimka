"use client";

import { useState } from "react";
import {
  BookOpen, Clock3, Focus, Heart, LockKeyhole, Pencil, Plus, Route, Sparkles, Target, Trophy, Wrench,
} from "lucide-react";
import { LoadState, PrimaryButton } from "@/components/ui";
import { apiFetch } from "@/lib/apiClient";
import { useLoad } from "@/lib/useLoad";
import { EntryForm } from "./EntryForm";
import { History } from "./History";
import { Suggest } from "./Suggest";
import { categories, displayDate, endpoint, topics, type Category, type Entry } from "./model";

const icons = {
  interests: Sparkles, skills: Wrench, achievements: Trophy, values: Heart,
  ambitions: Target, learning: BookOpen, decisions: Route, productivity: Focus,
};
const tabs = ["Темы", "Вывод AI", "История"] as const;
type Tab = typeof tabs[number];
type MapData = { entries: Entry[]; aiConfigured: boolean };

function Compass({ filled }: { filled: Set<Category> }) {
  return (
    <svg aria-hidden viewBox="0 0 88 88" className="h-20 w-20 shrink-0" fill="none">
      <circle cx="44" cy="44" r="34" stroke="currentColor" className="text-line" />
      <circle cx="44" cy="44" r="23" stroke="currentColor" strokeDasharray="1 3" className="text-ink-faint" />
      {categories.map((key, i) => (
        <g key={key} transform={`rotate(${i * 45} 44 44)`}
          className={filled.has(key) ? "text-brass" : "text-ink-faint"} stroke="currentColor">
          <path d="M44 37V14M44 3V6" />
          <circle cx="44" cy="10" r="3.5" fill={filled.has(key) ? "currentColor" : "#111316"} />
        </g>
      ))}
      <path fill="currentColor" className="text-brass" d="M44 34L46 42L54 44L46 46L44 54L42 46L34 44L42 42Z" />
    </svg>
  );
}

function MapView({ data, refresh }: { data: MapData; refresh: () => void }) {
  const [entries, setEntries] = useState(data.entries);
  const [tab, setTab] = useState<Tab>("Темы");
  const [filter, setFilter] = useState<Category | null>(null);
  const [editor, setEditor] = useState<{ category: Category; entry?: Entry } | null>(null);
  const [notice, setNotice] = useState("");
  const filled = new Set(entries.map((entry) => entry.category));
  const visible = filter ? entries.filter((entry) => entry.category === filter) : entries;

  function open(category: Category, entry?: Entry) {
    setEditor({ category, entry });
    setNotice("");
    window.scrollTo(0, 0);
  }

  function save(entry: Entry) {
    setEntries((items) => [entry, ...items.filter((item) => item.id !== entry.id)]);
    setEditor(null);
    setFilter(null);
    setTab("Темы");
    setNotice(entry.revision > 1 ? "Изменения сохранены" : "Запись добавлена");
    window.scrollTo(0, 0);
  }

  return (
    <div className="space-y-5 px-4 pb-5 pt-5 sm:px-5">
      <header className="flex items-center justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-ink-dim">
            <LockKeyhole size={13} aria-hidden /> Только для тебя
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Карта личности</h1>
          <p className="mt-1 text-sm text-ink-dim">{filled.size ? `Заполнено тем · ${filled.size} из 8` : "Восемь тем о тебе"}</p>
        </div>
        <Compass filled={filled} />
      </header>
      {editor ? (
        <EntryForm initial={editor.entry ?? { category: editor.category, text: "" }} entry={editor.entry}
          onSave={save} onCancel={() => setEditor(null)} onRefresh={refresh}
          onRemove={() => {
            setEntries(entries.filter((item) => item.id !== editor.entry?.id));
            setFilter(null);
            setNotice("Запись и все её версии удалены");
            setEditor(null);
          }} />
      ) : (
        <>
          <div className="grid grid-cols-3 border-b border-line text-sm" role="group" aria-label="Раздел карты">
            {tabs.map((name) => (
              <button key={name} aria-pressed={name === tab}
                className={`min-h-11 border-b-2 ${name === tab ? "border-brass text-brass" : "border-transparent text-ink-dim"}`}
                onClick={() => { setTab(name); setNotice(""); }}>{name}</button>
            ))}
          </div>
          {tab === "История" ? <History /> : tab === "Вывод AI" ? (
            <Suggest entries={entries} aiConfigured={data.aiConfigured} onSave={save}
              onAdd={() => open("interests")} onRefresh={refresh} />
          ) : (
            <>
              {!entries.length && <p className="text-sm leading-relaxed text-ink-dim">
                Выбери тему и добавь первый факт о себе. Ты решаешь, что попадёт в карту.
              </p>}
              <div className="grid grid-cols-2 gap-2">
                {categories.map((category) => {
                  const Icon = icons[category];
                  const count = entries.filter((entry) => entry.category === category).length;
                  const active = filter === category;
                  return (
                    <button key={category} aria-pressed={active}
                      onClick={() => {
                        setNotice("");
                        if (!count) open(category);
                        else setFilter(active ? null : category);
                      }}
                      className={`flex min-h-[74px] flex-col gap-2 rounded-md border px-3 py-2.5 text-left text-sm leading-tight ${active
                        ? "border-brass bg-panel-raised" : "border-line bg-panel"}`}>
                      <span className="flex w-full items-center justify-between">
                        <Icon aria-hidden className={count ? "text-brass" : "text-ink-dim"} size={17} />
                        {count ? <span className="font-mono text-xs text-brass">{count}</span>
                          : <Plus aria-hidden size={14} className="text-ink-dim" />}
                      </span>
                      <span className="max-w-full [overflow-wrap:anywhere]">{topics[category][0]}</span>
                    </button>
                  );
                })}
              </div>
              <PrimaryButton className="flex min-h-11 w-full items-center justify-center gap-2" onClick={() => open(filter ?? "interests")}>
                <Plus size={18} aria-hidden />Добавить запись
              </PrimaryButton>
              {notice && <p role="status" className="text-sm text-brass">{notice}</p>}
              {!!entries.length && (
                <section>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <h2 className="font-medium">{filter ? topics[filter][0] : "Все записи"} · {visible.length}</h2>
                    {filter && <button className="min-h-11 text-sm text-brass" onClick={() => setFilter(null)}>Сбросить</button>}
                  </div>
                  {visible.map((entry) => (
                    <article key={entry.id} className="border-b border-line py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm text-brass">{topics[entry.category][0]}</span>
                        <button className="flex min-h-11 items-center gap-1.5 text-xs text-ink-dim"
                          onClick={() => open(entry.category, entry)}>
                          <Pencil size={13} aria-hidden />Изменить
                        </button>
                      </div>
                      <p className="whitespace-pre-wrap text-[15px] leading-relaxed [overflow-wrap:anywhere]">{entry.text}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-1 text-xs text-ink-dim">
                        <Clock3 size={12} aria-hidden />{displayDate(entry.recordedAt)}
                        {entry.origin === "reviewed" && " · Вывод AI"}
                        {entry.revision > 1 && " · Исправлено"}
                      </div>
                    </article>
                  ))}
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

export default function ProfileMapPage() {
  const [version, setVersion] = useState(0);
  return <ProfileLoader key={version} refresh={() => setVersion(version + 1)} />;
}

function ProfileLoader({ refresh }: { refresh: () => void }) {
  const { data, state, error, reload } = useLoad(() => apiFetch<MapData>(endpoint));
  if (!data) return <LoadState state={state} error={error} onRetry={reload} />;
  return <MapView data={data} refresh={refresh} />;
}
