import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import type { Take } from "@/lib/reelPlan";

type Entry = { id: string; text: string; mime?: string | null; source?: string; day?: string };
type Day = { today: string; end: string; day: { items: Entry[] } };
type Evidence = { id: string; rawText?: string; transcript?: string };

export function Diary({ chosen, onSelect }: { chosen: string[]; onSelect: (entry: Entry, media?: Take) => void }) {
  const [date, setDate] = useState("");
  const [book, setBook] = useState<Day>();
  const [notes, setNotes] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    void apiFetch<{ evidences: Evidence[] }>("/api/journal", { cache: "no-store" })
      .then(({ evidences }) => {
        setNotes(evidences.map((e) => ({ id: e.id, text: e.rawText || e.transcript || "" })).filter((e) => e.text));
      })
      .catch(() => setError("Дневник недоступен. Можно вставить текст вручную."));
  }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    setBook(undefined);
    void apiFetch<Day>("/api/story" + (date ? "?date=" + date : ""), { cache: "no-store", signal: ctrl.signal })
      .then((result) => {
        if (!ctrl.signal.aborted) setBook(result);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setError("История за день недоступна. Проверь дату.");
      });
    return () => ctrl.abort();
  }, [date]);
  async function toggle(entry: Entry) {
    if (
      chosen.includes(entry.id) ||
      !entry.mime ||
      entry.source !== "entry" ||
      !/^(video|image)\//.test(entry.mime)
    ) {
      onSelect(entry);
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/story/media/" + encodeURIComponent(entry.id) + "?source=entry", {
        cache: "no-store",
      });
      if (!response.ok) throw Error();
      onSelect(entry, {
        file: new File([await response.blob()], "story", { type: entry.mime }),
        label: entry.text.slice(0, 60) || "История",
      });
    } catch {
      setError("Не удалось открыть кадр из истории.");
    } finally {
      setLoading(false);
    }
  }
  function option(e: Entry) {
    return (
      <label key={e.id} className="flex gap-2 py-2 text-sm">
        <input
          type="checkbox"
          checked={chosen.includes(e.id)}
          disabled={loading}
          className="mt-1 self-start accent-brass"
          onChange={() => void toggle(e)}
        />
        <span className="line-clamp-3 break-words">
          {e.mime?.startsWith("video") ? "Видео · " : e.mime?.startsWith("image") ? "Фото · " : ""}
          {e.text}
        </span>
      </label>
    );
  }
  return (
    <div className="space-y-2 border-l border-brass pl-3">
      <label className="block text-xs text-ink-dim">
        История за день
        <input
          type="date"
          value={date || book?.end || ""}
          max={book?.today}
          onChange={(e) => {
            setError("");
            setDate(e.target.value);
          }}
          className="mt-1 block w-full bg-panel p-2 text-sm text-ink"
        />
      </label>
      {book?.day.items.map(option)}
      {book && !book.day.items.length && <p className="text-xs text-ink-dim">Нет записей за этот день.</p>}
      {!!notes.length && (
        <details>
          <summary className="cursor-pointer text-sm text-brass">Последние записи дневника</summary>
          <div className="max-h-56 overflow-y-auto">{notes.map(option)}</div>
        </details>
      )}
      {error && (
        <p role="alert" className="text-xs">
          {error}
        </p>
      )}
    </div>
  );
}
