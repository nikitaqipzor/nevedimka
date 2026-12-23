import { useState } from "react";
import { Sparkles } from "lucide-react";
import type { CircleMember, ReportBook } from "@nevidimka/db";
import type { TeamInsights } from "../api/circles/reports/insights";
import { ApiError, apiFetch } from "@/lib/apiClient";
import { Panel, PrimaryButton } from "@/components/ui";
import { quiet } from "./controls";
import { bounds, comparison, shift, type Span } from "./period";

export const shortDate = (day: string) => new Date(day).toLocaleDateString("ru-RU", { timeZone: "UTC", day: "numeric", month: "short" });
const delta = (n: number) => n > 0 ? "+" + n : n === 0 ? "±0" : String(n);

function Analysis({ roomId, day, period }: { roomId: string; day: string; period: Span }) {
  const [insights,setInsights] = useState<TeamInsights>();
  const [pending,setPending] = useState(false);
  const [error,setError] = useState("");
  const [consent,setConsent] = useState(false);
  async function analyze() {
    if (!consent || pending) return;
    setPending(true); setError("");
    try {
      const result = await apiFetch<{ insights: TeamInsights }>("/api/circles/reports",{
        method:"POST", body: JSON.stringify({ action:"analyze", roomId,day,period,consent:true }),
      });
      setInsights(result.insights);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Проверь соединение и попробуй ещё раз.");
    } finally { setPending(false); }
  }
  return <Panel className="space-y-3 text-sm">
    <h3 className="flex items-center gap-2 font-medium"><Sparkles size={17} className="text-brass" />AI-разбор команды</h3>
    {insights ? <div className="space-y-3 leading-relaxed" role="status">
      <div><h4 className="text-brass">Что получилось</h4>{insights.achievement}</div>
      <div><h4 className="text-brass">Возможная трудность</h4>{insights.difficulty}</div>
      <div><h4 className="text-brass">На следующую неделю</h4>{insights.nextWeek}</div>
      <p className={quiet}>Разбор виден только тебе. Проверь выводы по цифрам выше.</p>
    </div> : <>
      <p className={quiet}>AI получит только общие числа за два периода. Имена, даты, тексты и файлы остаются в приложении. Ответ увидишь только ты.</p>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="size-5 shrink-0 accent-brass" checked={consent} disabled={pending}
          onChange={e => setConsent(e.target.checked)} />Разрешаю передать сводные числа для этого разбора
      </label>
      <PrimaryButton className="w-full" onClick={analyze} disabled={!consent || pending}>{pending ? "Разбираем итоги…" : "Получить разбор"}</PrimaryButton>
      {error && <p role="alert">{error}</p>}
    </>}
  </Panel>;
}

export function ReportTotals({ day, period, book, roomId, members, openDay }: {
  day: string; period: Span; book: ReportBook; roomId: string; members: CircleMember[]; openDay: (date: string) => void;
}) {
  const { start,end,previousStart,previousEnd } = bounds(day,period,book.today);
  const team = comparison(book.days,day,period,book.today);
  const points = Array.from({ length: team.length },(_,i) => {
    const date = shift(start,i);
    const rows = book.days.filter(r => r.day === date);
    return { date,steps: rows.reduce((n,r) => n+r.steps,0), reports: rows.filter(r => r.posted).length };
  });
  const peak = Math.max(1,...points.map(p => p.steps));
  const columns = ["days","steps","reports"] as const;
  return <div className="space-y-4">
    <div>
      <h3 className="font-medium">Итоги команды</h3>
      <p className={quiet}>Активных участников {team.current.people} из {members.length}. В активный день есть шаг или отчёт.</p>
    </div>
    <div>
      <div className="flex h-24 items-end gap-0.5 border-b border-line">
        {points.map(p => <button key={p.date} onClick={() => openDay(p.date)}
          className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
          aria-label={shortDate(p.date) + ", шагов " + p.steps + ", отчётов " + p.reports}>
          {p.reports > 0 && <span className="size-1.5 rounded-full bg-ink" />}
          <span className={"w-full max-w-7 rounded-t-sm " + (p.steps ? "bg-brass" : "bg-panel-raised")}
            style={{ height: Math.max(2,80*p.steps/peak) + "%" }} />
        </button>)}
      </div>
      <div className="mt-1 flex justify-between text-xs text-ink-dim"><span>{shortDate(start)}</span><span>{shortDate(end)}</span></div>
      <p className={quiet}>Высота столбца показывает шаги. Точка означает, что есть отчёт. Нажми на день для подробностей.</p>
    </div>
    <table className="w-full table-fixed text-right text-sm tabular-nums">
      <thead className="text-xs text-ink-dim"><tr>
        <th className="w-[35%] text-left font-normal">Участник</th>
        <th className="font-normal">Дни</th><th className="font-normal">Шаги</th><th className="font-normal">Отчёты</th>
      </tr></thead>
      <tbody>{[null,...members].map(m => {
        const { current,previous } = m ? comparison(book.days,day,period,book.today,m.id) : team;
        return <tr key={m?.id ?? "team"} className="border-b border-line">
          <th scope="row" className={"py-3 text-left font-medium " + (!m ? "text-brass" : "")}>
            {m ? m.nickname + (m.me ? " · ты" : "") : "Вместе"}
          </th>
          {columns.map(k => <td key={k} className="py-2">{current[k]}
            <span className="block text-xs text-ink-dim">{delta(current[k] - previous[k])}</span>
          </td>)}
        </tr>;
      })}</tbody>
    </table>
    <p className={quiet}>Под цифрами — изменение относительно {shortDate(previousStart)} – {shortDate(previousEnd)}.
      Дни команды считаются без повторов. В итогах только видимые тебе данные нынешних участников.</p>
    {team.current.days ? <Analysis roomId={roomId} day={day} period={period} key={JSON.stringify(team)} />
      : <p className="text-sm">Разбор станет доступен после первого шага или отчёта за период.</p>}
  </div>;
}
