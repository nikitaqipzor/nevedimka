"use client";

import { useState } from "react";
import { ChevronLeft, Sparkles } from "lucide-react";
import { GhostButton, Panel } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/apiClient";
import { type Reading, dateLabel } from "./types";

const states: Record<string, string> = {
  active: "В работе", completed: "Достигнута", abandoned: "Остановлена", draft: "Черновик",
  planned: "В планах", in_progress: "В работе", partially_done: "Частично",
  done: "Готово", skipped: "Пропуск", postponed: "Отложено", cancelled: "Отменено",
};
const kinds = { mission: "Цель", milestone: "Этап", task: "Задача" };

export function Reader({ capsule, onClose }: { capsule: Reading; onClose: () => void }) {
  const { item, letter, mime, progress } = capsule;
  const base = "/api/capsules/" + item.id;
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const [failed, setFailed] = useState(false);

  async function analyze() {
    setError("");
    setBusy(true);
    try {
      const result = await apiFetch<{ reply: string }>(base + "/analyze", {
        method: "POST", body: JSON.stringify({ consent: true }),
      });
      setReply(result.reply);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Разбор не загрузился. Проверьте связь.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="space-y-4 [overflow-wrap:anywhere]">
      <button type="button" onClick={onClose} className="flex min-h-11 items-center gap-1 text-sm text-brass">
        <ChevronLeft size={17} /> Все капсулы
      </button>
      <Panel>
        <h2 className="text-lg font-medium">Из прошлого</h2>
        <p className="mt-1 text-xs text-ink-dim">Отправлено {dateLabel(item.createdAt, item.timezone)}</p>
        {letter && <p className="mt-4 whitespace-pre-wrap border-t border-dashed pt-4 leading-7">{letter}</p>}
        {mime === "image/jpeg" && (
          <img src={base + "/media"} alt="Фото из капсулы" onError={() => setFailed(true)}
            className="mt-4 max-h-96 w-full rounded-sm object-contain" />
        )}
        {mime === "video/mp4" && (
          <video controls playsInline preload="metadata" src={base + "/media"} onError={() => setFailed(true)}
            className="mt-4 max-h-96 w-full rounded-sm" />
        )}
        {failed && <p role="alert" className="mt-2 text-sm">Вложение не загрузилось. Откройте капсулу ещё раз.</p>}
      </Panel>
      <Panel>
        <h2 className="font-medium">Тогда и сейчас</h2>
        <p className="mt-1 text-xs leading-5 text-ink-dim">Сравнение с текущими записями приложения</p>
        {progress.goals.length === 0 && (
          <p className="mt-3 text-sm">При отправке не было активной цели и незакрытых задач.</p>
        )}
        <ul className="mt-2 divide-y">
          {progress.goals.map((goal, index) => (
            <li key={index} className="py-3">
              <div className="mb-1 text-xs text-ink-dim">{kinds[goal.kind]}</div>
              <p className="text-sm">{goal.title}</p>
              {goal.newTitle && <p className="mt-1 text-sm text-ink-dim">Теперь «{goal.newTitle}»</p>}
              <p className="mt-1 text-sm text-ink-dim">
                {states[goal.before] ?? goal.before} → <span className={goal.current ? "text-brass" : ""}>
                  {goal.current ? (states[goal.current] ?? goal.current) : "Нет записи"}
                </span>
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-2 border-t border-dashed pt-3 text-sm leading-6">
          С отправки создано задач — {progress.tasksCreated}, из них выполнено — {progress.tasksDone}.
          Добавлено отчётов — {progress.reports}.
        </p>
      </Panel>
      <Panel>
        <h2 className="flex items-center gap-2 font-medium"><Sparkles size={17} className="text-brass" /> Разбор с AI</h2>
        {reply ? <p className="mt-3 whitespace-pre-wrap text-sm leading-6">{reply}</p> : (
          <>
            <p className="my-3 text-xs leading-5 text-ink-dim">
              По кнопке AI получит только статусы, отметки о переименовании и числа из сверки.
              Письмо, названия и файл останутся в приложении.
            </p>
            {error && <p role="alert" className="mb-3 text-sm">{error}</p>}
            <GhostButton className="min-h-11 w-full" onClick={analyze} disabled={busy}>
              {busy ? "Наставник сверяет цели…" : "Передать сводку и разобрать"}
            </GhostButton>
          </>
        )}
      </Panel>
    </article>
  );
}
