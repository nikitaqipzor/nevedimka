import { useState } from "react";
import type { ProfileMapSuggestion } from "@nevidimka/ai";
import { GhostButton, Panel, PrimaryButton } from "@/components/ui";
import { apiFetch, ApiError } from "@/lib/apiClient";
import { displayDate, endpoint, message, reference, topics, type Entry } from "./model";
import { EntryForm } from "./EntryForm";

interface Props {
  entries: Entry[];
  aiConfigured: boolean;
  onAdd: () => void;
  onSave: (entry: Entry) => void;
  onRefresh: () => void;
}

export function Suggest({ entries, aiConfigured, onAdd, onSave, onRefresh }: Props) {
  const [selected, setSelected] = useState<Entry[]>([]);
  const [draft, setDraft] = useState<ProfileMapSuggestion | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [stale, setStale] = useState(false);

  async function generate() {
    setBusy(true);
    setFeedback("");
    try {
      const { suggestion } = await apiFetch<{ suggestion: ProfileMapSuggestion | null }>(endpoint + "/suggest", {
        method: "POST", body: JSON.stringify({ sources: selected.map(reference) }),
      });
      setDraft(suggestion);
      if (suggestion) window.scrollTo(0, 0);
      if (!suggestion) setFeedback("Пока мало оснований для вывода. Попробуй выбрать другие записи.");
    } catch (error) {
      setFeedback(message(error));
      setStale(error instanceof ApiError && error.status === 409);
    } finally {
      setBusy(false);
    }
  }

  if (!aiConfigured || !entries.length) {
    return (
      <Panel>
        <h2 className="font-medium">{aiConfigured ? "Пока нет записей" : "AI не подключён"}</h2>
        <p className="my-3 text-sm text-ink-dim">
          {aiConfigured ? "Добавь запись, чтобы выбрать её для разбора."
            : "Заполняй карту вручную. Изменения по-прежнему сохраняются в истории."}
        </p>
        <PrimaryButton onClick={onAdd}>Добавить запись</PrimaryButton>
      </Panel>
    );
  }

  if (draft) {
    const sources = draft.sources.map((number) => selected[number - 1]);
    return (
      <div className="space-y-3">
        <div className="border-l-2 border-brass pl-3 text-sm leading-relaxed">
          <h2 className="font-medium text-brass">На чём основан вывод</h2>
          <p className="mt-1 [overflow-wrap:anywhere]">{draft.reason}</p>
          <ul className="mt-2 space-y-2 text-ink-dim">
            {sources.map((source) => (
              <li key={source.id} className="whitespace-pre-wrap [overflow-wrap:anywhere]">«{source.text}»</li>
            ))}
          </ul>
        </div>
        <EntryForm initial={draft} sources={sources} onSave={onSave} onRefresh={onRefresh}
          onCancel={() => {
            setDraft(null);
            setSelected([]);
            setFeedback("Вывод отклонён. В карту ничего не добавлено.");
            window.scrollTo(0, 0);
          }} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-medium">Какие записи связаны?</h2>
      <p className="text-sm leading-relaxed text-ink-dim">
        Отметь до восьми записей. По кнопке ниже в OpenAI уйдут только их темы и тексты.
        Ты сможешь проверить, изменить или отклонить вывод.
      </p>
      <fieldset disabled={busy} className="max-h-[46dvh] min-w-0 overflow-y-auto divide-y divide-line rounded-md border border-line bg-panel">
        {entries.map((entry) => {
          const checked = selected.includes(entry);
          return (
            <label className="flex cursor-pointer items-start gap-3 p-3" key={entry.id}>
              <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-brass"
                checked={checked} disabled={selected.length >= 8 && !checked}
                onChange={() => {
                  setFeedback("");
                  setSelected(checked ? selected.filter((e) => e !== entry) : [...selected, entry]);
                }} />
              <span className="min-w-0 text-sm">
                <span className="mb-1 block text-xs text-ink-dim">{topics[entry.category][0]} · {displayDate(entry.recordedAt)}</span>
                <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{entry.text}</span>
              </span>
            </label>
          );
        })}
      </fieldset>
      {feedback && <p role="status" className="text-sm">{feedback}</p>}
      {stale && <GhostButton onClick={onRefresh}>Обновить карту</GhostButton>}
      <PrimaryButton className="w-full" disabled={busy || !selected.length} onClick={generate}>
        {busy ? "Ищем связь…" : `Отправить в AI · выбрано ${selected.length} из 8`}
      </PrimaryButton>
    </div>
  );
}
