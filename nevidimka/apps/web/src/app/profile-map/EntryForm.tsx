import { useState } from "react";
import type { ProfileMapFact } from "@nevidimka/db";
import { apiFetch, ApiError } from "@/lib/apiClient";
import { GhostButton, Panel, PrimaryButton } from "@/components/ui";
import { categories, endpoint, message, reference, topics, type Category, type Entry } from "./model";

interface Props {
  initial: ProfileMapFact;
  entry?: Entry;
  sources?: Entry[];
  onSave: (entry: Entry) => void;
  onRemove?: () => void;
  onCancel: () => void;
  onRefresh: () => void;
}

export function EntryForm({ initial, entry, sources, onSave, onRemove, onCancel, onRefresh }: Props) {
  const [category, setCategory] = useState<Category>(initial.category);
  const [text, setText] = useState(initial.text);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (confirm && entry && onRemove) {
        await apiFetch(endpoint, { method: "DELETE", body: JSON.stringify(reference(entry)) });
        onRemove();
        return;
      }
      const body = {
        ...(entry && reference(entry)), category, text: text.trim(), sources: sources?.map(reference),
      };
      const { entry: saved } = await apiFetch<{ entry: Entry }>(endpoint, {
        method: entry ? "PATCH" : "POST", body: JSON.stringify(body),
      });
      onSave(saved);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const unchanged = entry && entry.text === text.trim() && entry.category === category;
  const field = "mt-1.5 block w-full rounded-sm border border-line bg-base p-3 text-[16px] text-ink";
  return (
    <Panel>
      <h2 className="text-lg font-medium">{sources ? "Проверь вывод AI" : entry ? "Изменить запись" : "Новая запись"}</h2>
      <fieldset className="mt-4 min-w-0 space-y-4" disabled={busy}>
        <label className="block text-sm text-ink-dim">
          Тема
          <select className={field} value={category} disabled={confirm}
            onChange={(event) => setCategory(event.target.value as Category)}>
            {categories.map((key) => <option key={key} value={key}>{topics[key][0]}</option>)}
          </select>
        </label>
        <label className="block text-sm text-ink-dim">
          {sources ? "Исправь формулировку, если нужно" : topics[category][1]}
          <textarea className={field} rows={4} value={text} maxLength={600} disabled={confirm}
            onChange={(event) => setText(event.target.value)} placeholder="Напиши своими словами…" />
          <span className="mt-1 block text-right font-mono text-xs">{text.length} / 600</span>
        </label>
        {confirm ? (
          <>
            <p className="text-sm">Удалить эту запись вместе со всей историей правок? Другие записи останутся. Отменить удаление нельзя.</p>
            <div className="flex flex-wrap gap-2">
              <GhostButton className="border-warn" onClick={submit}>Да, удалить</GhostButton>
              <GhostButton onClick={() => setConfirm(false)}>Оставить</GhostButton>
            </div>
          </>
        ) : (
          <>
            <p className="text-xs leading-relaxed text-ink-dim">
              {entry ? "Предыдущая версия останется в истории до удаления записи."
                : sources ? "В карту попадут только принятый текст и тема." : "Запись останется личной. Отправка в AI — только по твоему выбору."}
            </p>
            <div className="flex flex-wrap gap-2">
              <PrimaryButton className="flex-1" disabled={busy || !text.trim() || unchanged} onClick={submit}>
                {busy ? "Сохраняем…" : sources ? "Принять" : "Сохранить"}
              </PrimaryButton>
              <GhostButton onClick={onCancel}>{sources ? "Отклонить" : "Отмена"}</GhostButton>
            </div>
            {entry && onRemove && <button className="min-h-11 text-sm text-ink-dim underline underline-offset-4"
              onClick={() => setConfirm(true)}>Удалить запись</button>}
          </>
        )}
      </fieldset>
      {error != null && <p className="mt-3 text-sm" role="alert">{message(error)}</p>}
      {error instanceof ApiError && error.status === 409 &&
        <GhostButton className="mt-2" onClick={onRefresh}>Закрыть и обновить</GhostButton>}
    </Panel>
  );
}
