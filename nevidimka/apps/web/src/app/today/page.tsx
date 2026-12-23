"use client";

import Link from "next/link";
import { Compass, PenSquare } from "lucide-react";

import { useState } from "react";
import type { Task } from "@nevidimka/shared-types";
import { apiFetch, ApiError } from "@/lib/apiClient";
import { useLoad } from "@/lib/useLoad";
import { DayGauge } from "@/components/DayGauge";
import { CapsuleReminder } from "../capsules/CapsuleReminder";
import { CheckInForm } from "@/components/CheckInForm";
import { TaskCard } from "@/components/TaskCard";
import { EmptyState, Eyebrow, LoadState, Panel, PrimaryButton } from "@/components/ui";

interface TodayResponse {
  aiConfigured?: boolean;
  state: "no_mission" | "needs_checkin" | "no_plan_yet" | "ready";
  dayNumber?: number;
  programLength?: number;
  missionTitle?: string;
  directions?: string[];
  userFirstName?: string;
  plan?: {
    id: string;
    aiSummary?: string;
    checkIn?: { sleepQuality?: number; energy?: number; mood?: number; stress?: number };
    eveningReviewNote?: string;
  };
  nextStep?: string;
  taskIdsWithEvidence?: string[];
  tasks?: Task[];
}

export default function TodayPage() {
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<string | null>(null);
  const [manualTask, setManualTask] = useState("");
  const [eveningNote, setEveningNote] = useState<string | null>(null);
  const {
    data,
    state: loadState,
    error: loadError,
    reload: load,
  } = useLoad<TodayResponse>(() => apiFetch<TodayResponse>("/api/today"));

  async function submitCheckIn(values: {
    sleepQuality: number;
    energy: number;
    mood: number;
    stress: number;
  }) {
    setBusy(true);
    setIssue(null);
    try {
      const result = await apiFetch<{ requiresManualTask?: boolean }>("/api/today", {
        method: "POST",
        body: JSON.stringify({ action: "checkin", ...values }),
      });
      if (result.requiresManualTask && data?.aiConfigured) setIssue("AI-планировщик сейчас недоступен. Можно записать задачу вручную.");
      await load();
    } catch (err) {
      setIssue(err instanceof ApiError ? err.message : "Не удалось сохранить чек-ин.");
    } finally {
      setBusy(false);
    }
  }

  async function saveManualTask(form: HTMLFormElement) {
    const direction = new FormData(form).get("direction");
    const body: Record<string, string> = { action: "manual_task", title: manualTask };
    if (typeof direction === "string" && direction) body.direction = direction;
    await saveTodayChange(body, "Не удалось сохранить задачу.");
  }

  async function saveTodayChange(body: Record<string, string>, fallbackError: string) {
    setBusy(true);
    setIssue(null);
    try {
      await apiFetch("/api/today", { method: "POST", body: JSON.stringify(body) });
      setEveningNote(null);
      await load();
    } catch (err) {
      setIssue(err instanceof ApiError ? err.message : fallbackError);
    } finally {
      setBusy(false);
    }
  }

  // Loading, offline, and error all render here; only a successful load
  // falls through to the screen itself. `data` can still be null on an
  // error after a previous success, so the guard stays.
  if (loadState !== "ready" || !data) {
    return <LoadState state={loadState} error={loadError} onRetry={load} />;
  }

  if (data.state === "no_mission") {
    return (
      <div className="px-5 pt-8">
        <Eyebrow>Невидимка</Eyebrow>
        <CapsuleReminder />
        <div className="mt-6">
          <EmptyState
            title="Миссия ещё не запущена"
            hint="Можно начать прямо здесь — или командой /start в боте."
          />
          <Link href="/onboarding" className="mt-4 block">
            <PrimaryButton className="w-full">Начать путь</PrimaryButton>
          </Link>
        </div>
      </div>
    );
  }

  const tasks = data.tasks ?? [];
  const active = tasks.filter(({ status }) =>
    status === "planned" || status === "in_progress" || status === "partially_done"
  );
  const next = active.find(task => task.status === "in_progress")
    ?? active.find(task => task.isMainTask)
    ?? active[0];
  const finished = tasks.filter(task => task.status === "done").length;
  const needsReview = next && data.taskIdsWithEvidence?.includes(next.id) && next.completionPercent == null;

  return (
    <div className="px-5 pt-6">
      <DayGauge
        dayNumber={data.dayNumber ?? 0}
        programLength={data.programLength ?? 1}
        label={data.missionTitle}
      />

      <nav aria-label="Быстрый доступ" className="mt-5 grid grid-cols-2 gap-2">
        <Link href="/studio" className="flex min-h-11 items-center justify-center gap-2 rounded-sm border border-line bg-panel px-2 text-sm text-ink">
          <PenSquare aria-hidden="true" size={16} className="text-brass" /> Студия
        </Link>
        <Link href="/skills" className="flex min-h-11 items-center justify-center gap-2 rounded-sm border border-line bg-panel px-2 text-sm text-ink">
          <Compass aria-hidden="true" size={16} className="text-brass" /> Навыки
        </Link>
      </nav>

      <div className="mt-4 space-y-3">
        <CapsuleReminder />
        {data.state === "ready" && (
          <section className="border-l-2 border-brass pl-3">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <Eyebrow>{next || !data.plan?.eveningReviewNote ? "Следующий шаг" : "Итог сохранён"}</Eyebrow>
              <span className="text-xs tabular-nums text-ink-dim">Завершено задач: {finished}</span>
            </div>
            {next ? (
              <a className="block break-words py-2 text-sm text-brass" href={`#task-${next.id}`}>
                {needsReview ? "Оценить отчёт" : next.status === "planned" ? "К задаче" : "Продолжить"} → {next.title}
              </a>
            ) : !data.plan?.eveningReviewNote && (
              <a className="block py-2 text-sm text-brass" href="#evening-review">Подвести итоги и выбрать шаг на завтра</a>
            )}
          </section>
        )}
        {issue && <p role="status" className="text-sm text-warn">{issue}</p>}
        {data.state === "needs_checkin" && (
          <CheckInForm onSubmit={submitCheckIn} busy={busy} />
        )}

        {data.state === "no_plan_yet" && data.plan?.checkIn && (
          <Panel>
            <div className="text-sm text-ink-dim">
              Чек-ин записан. Какой главный шаг сделаешь сегодня?
            </div>
            {data.aiConfigured && <button
              className="mt-3 text-sm text-brass underline underline-offset-2"
              disabled={busy}
              onClick={() =>
                submitCheckIn({
                  sleepQuality: data.plan!.checkIn!.sleepQuality ?? 3,
                  energy: data.plan!.checkIn!.energy ?? 3,
                  mood: data.plan!.checkIn!.mood ?? 3,
                  stress: data.plan!.checkIn!.stress ?? 3,
                })
              }
            >
              Сформировать план
            </button>}
            <form
              className="mt-4 space-y-2"
              onSubmit={(event) => { event.preventDefault(); void saveManualTask(event.currentTarget); }}
            >
              <label className="block text-sm text-ink" htmlFor="manual-task">Главная задача вручную</label>
              <input
                id="manual-task"
                maxLength={300}
                value={manualTask}
                onChange={(event) => setManualTask(event.target.value)}
                className="w-full rounded-sm border border-line bg-panel-raised p-2.5 text-sm text-ink"
              />
              {data.nextStep && (
                <button
                  className="block text-left text-sm text-brass underline underline-offset-2"
                  type="button"
                  onClick={() => setManualTask(data.nextStep ?? "")}
                >
                  Взять вечерний шаг: {data.nextStep}
                </button>
              )}
              {!!data.directions?.length && (
                <label className="block pt-2 text-sm text-ink">Направление для карты навыков
                  <select name="direction" defaultValue={data.directions.length === 1 ? data.directions[0] : ""}
                    className="mt-2 block w-full rounded-sm border border-line bg-panel-raised p-2.5 text-sm text-ink">
                    <option value="">Без направления</option>
                    {data.directions.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </label>
              )}
              <PrimaryButton type="submit" disabled={busy || !manualTask.trim()}>Сохранить задачу</PrimaryButton>
            </form>
          </Panel>
        )}

        {data.state === "ready" && (
          <>
            {data.plan?.aiSummary && (
              <Panel>
                <p className="text-sm leading-relaxed text-ink">{data.plan.aiSummary}</p>
              </Panel>
            )}
            {tasks.map((task) => (
              <div key={task.id} id={`task-${task.id}`} className="scroll-mt-4">
                <TaskCard task={task} aiConfigured={data.aiConfigured} hasReport={data.taskIdsWithEvidence?.includes(task.id)} onChanged={load} />
              </div>
            ))}
            <Panel>
              <form
                className="space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void saveTodayChange({ action: "evening_review", text: eveningNote ?? data.plan?.eveningReviewNote ?? "" }, "Не удалось сохранить итог.");
                }}
              >
                <label className="block text-sm text-ink" htmlFor="evening-review">Вечерний итог</label>
                <textarea
                  id="evening-review"
                  rows={3}
                  maxLength={2000}
                  placeholder="Первая строка — итоги. Вторая — шаг на завтра."
                  value={eveningNote ?? data.plan?.eveningReviewNote ?? ""}
                  onChange={(event) => setEveningNote(event.target.value)}
                  className="w-full rounded-sm border border-line bg-panel-raised p-2.5 text-sm text-ink"
                />
                <PrimaryButton type="submit" disabled={busy || !eveningNote?.trim()}>Сохранить итог</PrimaryButton>
                {data.plan?.eveningReviewNote && <p role="status" className="text-xs text-ink-dim">Итог сохранён.</p>}
              </form>
            </Panel>
          </>
        )}
      </div>
    </div>
  );
}
