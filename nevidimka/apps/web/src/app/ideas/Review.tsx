import { useEffect, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, Check, Clock3, Wallet, Wrench } from "lucide-react";
import type { Idea } from "@nevidimka/shared-types";
import type { IncubatorReview } from "@nevidimka/db";
import { ApiError, apiFetch } from "@/lib/apiClient";
import { PrimaryButton } from "@/components/ui";

type Props = {
  idea: Idea;
  review: IncubatorReview;
  onBack: () => void;
};

export function Review({ idea, review, onBack }: Props) {
  const { analysis, reviewId } = review;
  const { category, title, goal, resources, stages, options, risks, tasks } = analysis;
  const [planned, setPlanned] = useState(review.planned);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [needsPlan, setNeedsPlan] = useState(false);
  const minutes = selected.reduce((total, i) => total + tasks[i].minutes, 0);
  const complete = tasks.every((_, index) => planned[index]);

  useEffect(() => { window.scrollTo(0, 0); }, []);

  async function transfer() {
    if (!selected.length || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    setNeedsPlan(false);
    try {
      const result = await apiFetch<Pick<IncubatorReview, "planned"> & { added: number }>("/api/ideas/incubator", {
        method: "POST",
        body: JSON.stringify({ action: "plan", ideaId: idea.id, reviewId, indexes: selected }),
      });
      setPlanned(result.planned);
      setSelected([]);
      setNotice(result.added ? `Добавлено задач на сегодня — ${result.added}.` : "Эти шаги уже есть в плане.");
    } catch (err) {
      setNeedsPlan(err instanceof ApiError && err.status === 409);
      setError(err instanceof ApiError ? err.message : "Нет ответа. Попробуй ещё раз, задачи не продублируются.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="px-5 pb-8 pt-3 text-sm leading-relaxed [overflow-wrap:anywhere]">
      <button className="flex min-h-11 items-center gap-2 text-ink-dim" onClick={onBack} disabled={busy}>
        <ArrowLeft size={16} aria-hidden /> К идеям
      </button>
      <header className="border-l-2 border-brass pl-4">
        <p className="font-mono text-xs text-brass">{category} · Разбор AI</p>
        <h1 className="mt-1 text-xl font-semibold leading-tight">{title}</h1>
        <p className="mt-2">{goal}</p>
      </header>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-x-2">
        <details className="min-w-0 flex-1">
          <summary className="cursor-pointer py-3 text-ink-dim">Исходная идея</summary>
          <p className="whitespace-pre-wrap text-ink-dim">{idea.text}</p>
        </details>
        <a href="#steps" className="flex items-center gap-1 py-3 text-brass">К задачам <ArrowDown aria-hidden size={14} /></a>
      </div>

      <section className="mt-3">
        <h2 className="text-[16px] font-semibold">Варианты реализации</h2>
        {options.map(({ approach, tradeoff }, index) => (
          <div key={index} className="mt-3 flex gap-3">
            <span className="font-mono text-brass">{String.fromCharCode(1040 + index)}</span>
            <div className="min-w-0"><p>{approach}</p><p className="text-ink-dim">{tradeoff}</p></div>
          </div>
        ))}
      </section>
      <section className="mt-6">
        <h2 className="text-[16px] font-semibold">Что может помешать</h2>
        {risks.map(({ problem, mitigation }, index) => (
          <div key={index} className="mt-3">
            <p>{problem}</p>
            <p className="mt-0.5 flex gap-2 text-ink-dim">
              <ArrowRight size={15} aria-hidden className="mt-1 shrink-0 text-brass" />{mitigation}
            </p>
          </div>
        ))}
      </section>

      <section className="my-6 rounded-md bg-panel p-4">
        <h2 className="text-[16px] font-semibold">Оценка ресурсов</h2>
        <dl className="mt-3 space-y-3">
          {([
            ["Время", Clock3, resources.time],
            ["Бюджет", Wallet, resources.budget],
            ["Что понадобится", Wrench, resources.needs],
          ] as const).map(([label, Icon, value]) => (
            <div key={label}>
              <dt className="flex items-center gap-2 text-xs text-ink-dim"><Icon size={14} aria-hidden />{label}</dt>
              <dd className="ml-[22px] mt-0.5">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section>
        <h2 className="text-[16px] font-semibold">Этапы</h2>
        <ol className="ml-3 mt-4 border-l border-line">
          {stages.map(({ action, outcome }, index) => (
            <li key={index} className="relative pb-5 pl-6">
              <span className="absolute -left-3 top-0 grid size-6 place-items-center rounded-full border border-brass-dim bg-base font-mono text-xs text-brass">{index + 1}</span>
              <p>{action}</p>
              <p className="mt-0.5 text-ink-dim">{outcome}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="steps" className="scroll-mt-4 border-t border-brass-dim pt-4">
        <h2 className="text-lg font-semibold">Первые задачи</h2>
        {!complete && <p className="mt-1 text-ink-dim">Выбери шаги на сегодня. Главная задача останется прежней.</p>}
        <div className="mt-2 divide-y divide-line">
          {tasks.map((task, i) => (
            <label key={i} className="flex items-start gap-3 py-3">
              {planned[i]
                ? <Check className="mt-0.5 shrink-0 text-done" size={20} aria-hidden />
                : <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-brass" checked={selected.includes(i)}
                    disabled={busy} onChange={event => {
                      setSelected(event.target.checked ? [...selected, i].sort() : selected.filter(key => key !== i));
                      setNotice("");
                    }} />}
              <span>{task.title}
                <span className="mt-1 block font-mono text-xs text-ink-dim">
                  {task.minutes} мин{planned[i] && " · В плане на " + planned[i].split("-").reverse().join(".")}
                </span>
              </span>
            </label>
          ))}
        </div>
        {!complete && <PrimaryButton className="mt-2 min-h-11 w-full" disabled={busy || !selected.length} onClick={transfer}>
          {busy ? "Добавляю…" : `Добавить на сегодня${minutes ? " · " + minutes + " мин" : ""}`}
        </PrimaryButton>}
        {error && <p role="alert" className="mt-3">{error}</p>}
        {notice && <p role="status" className="mt-3">{notice}</p>}
        {(needsPlan || Object.keys(planned).length > 0) && (
          <a href="/today" className="flex min-h-11 items-center gap-2 text-brass">Открыть «Сегодня» <ArrowRight aria-hidden size={16} /></a>
        )}
      </section>
    </article>
  );
}
