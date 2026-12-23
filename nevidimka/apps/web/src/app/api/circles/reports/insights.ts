import { AiResponseParseError, callRole, parseJsonResponse } from "@nevidimka/ai";
import { logAiCall, type ReportBook } from "@nevidimka/db";
import { comparison, type Span } from "../../../circles/period";

export type TeamInsights = { achievement: string; difficulty: string; nextWeek: string };
const systemPrompt = `Подготовь короткий разбор общих результатов команды по-русски.
current и previous описывают выбранный и предыдущий периоды. length и previousLength — длительность в днях.
days — дни с активностью, steps — шаги по общим заданиям, reports — видимые отчёты, people — активные участники.
Данные могут быть неполными. Отсутствие записей не означает отсутствие работы. Сравнивай с учётом длины периода.
Опиши подтверждённое цифрами достижение, одну возможную трудность или ограничение данных и конкретное предложение на следующую неделю.
Не выдумывай причин, целей или людей. Не оценивай отдельных участников. Верни только JSON с тремя короткими строками
{"achievement":"...","difficulty":"...","nextWeek":"..."} до 500 символов каждая.`;

type Dependencies = { callRole: typeof callRole; logAiCall: (record: Parameters<typeof logAiCall>[0]) => Promise<unknown> };

export async function teamInsights(userId: string, book: ReportBook, day: string, period: Span,
  deps: Dependencies = { callRole, logAiCall }): Promise<TeamInsights> {
  const input = comparison(book.days, day, period, book.today);
  if (!input.current.days) throw new Error("No data");
  let usage: { tokensIn: number; tokensOut: number; costUsd: number } | undefined;
  let valid = false;
  try {
    const result = await deps.callRole({ userId, input, systemPrompt, maxTokens: 650 });
    usage = result;
    const parsed = parseJsonResponse<TeamInsights>(result.raw);
    const fields = [parsed?.achievement,parsed?.difficulty,parsed?.nextWeek];
    if (!fields.every(s => typeof s === "string" && s.trim() && s.length <= 500 && !s.includes("\0"))) {
      throw new Error("Invalid analysis");
    }
    valid = true;
    return { achievement: parsed.achievement, difficulty: parsed.difficulty, nextWeek: parsed.nextWeek };
  } catch (e) {
    if (e instanceof AiResponseParseError) usage = e;
    throw e;
  } finally {
    if (usage) await deps.logAiCall({
      userId, role: "behavior_analyst", input: { feature: "circle-reports", period }, output: { valid },
      tokensIn: usage.tokensIn, tokensOut: usage.tokensOut, costUsd: usage.costUsd,
    });
  }
}
