import { AiRateLimitExceededError, chatWithMentor } from "@nevidimka/ai";
import { capsuleProgress, getUserById, logAiCall } from "@nevidimka/db";
import { dayNumberFor, todayInTimezone } from "@/lib/dates";
import { type CapsuleParams, json, unavailable, validId, withOwner } from "../../responses";

export function POST(req: Request, { params }: CapsuleParams) {
  return withOwner(async userId => {
    const { id } = await params;
    if (!validId(id)) return unavailable();
    if ((await req.json().catch(() => null))?.consent !== true) {
      return json({ message: "Для разбора нужно согласие." }, 400);
    }
    const progress = await capsuleProgress(userId, id);
    if (!progress) return unavailable();
    const user = await getUserById(userId);
    if (!user) return unavailable();

    // Send statuses and counts only, including on role parse failures logged by the AI package.
    const { goals, tasksCreated, tasksDone, reports } = progress;
    const summary = {
      goals: goals.map(({ kind, before, current, newTitle }) => ({ kind, before, current, renamed: !!newTitle })),
      tasksCreated, tasksDone, reports,
    };
    try {
      const result = await chatWithMentor({
        context: {
          missionTitle: "Сверка целей капсулы времени",
          dayNumber: dayNumberFor(user.day0Date, todayInTimezone(user.timezone)),
          programLength: user.programLength,
        },
        history: [],
        message: "Кратко сравни статусы целей тогда и сейчас, назови подтверждённые изменения и один следующий шаг. " +
          "null означает нет данных, renamed — название изменилось. Не угадывай содержание целей. " +
          "tasksDone — выполненные из tasksCreated, созданных после отправки. reports — число отчётов с отправки. " +
          JSON.stringify(summary),
      }, userId);
      const { tokensIn, tokensOut, costUsd } = result;
      await logAiCall({ userId, role: "orchestrator", input: { source: "capsules" }, output: { ok: true },
        tokensIn, tokensOut, costUsd });
      return json({ reply: result.output.reply });
    } catch (err) {
      if (err instanceof AiRateLimitExceededError) {
        return json({ message: "Достигнут лимит разборов. Попробуйте позже." }, 429);
      }
      return json({ message: "Наставник сейчас недоступен. Сверка целей остаётся здесь." }, 503);
    }
  });
}
