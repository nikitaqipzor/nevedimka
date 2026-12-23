import { addEvidence, getTaskById, logAiCall, saveTaskTextReport, setReportedTaskProgress } from "@nevidimka/db";
import { reviewEvidence } from "@nevidimka/ai";
import { validateTextLength } from "@nevidimka/shared-types";
import type { Bot } from "grammy";
import { InlineKeyboard } from "grammy";
import { createLogger } from "@nevidimka/logger";
import { saveTelegramFile } from "../services/storage.js";
import { transcribeAudio } from "../services/asr.js";
import type { BotContext } from "../types.js";

const log = createLogger("bot:report");

export async function handleReportRequest(ctx: BotContext, taskId: string): Promise<void> {
  const task = await getTaskById(ctx.session.userId!, taskId);
  if (!task) {
    await ctx.reply("Не нашёл задачу для отчёта. Открой /today.");
    return;
  }
  ctx.session.awaiting = { kind: "report", taskId };
  await ctx.reply(
    "Пришли отчёт: текстом, голосовым или видео-кружком.\n" +
      "Кратко — что сделано по факту."
  );
}

export async function handleReportText(ctx: BotContext, text: string): Promise<void> {
  const awaiting = ctx.session.awaiting;
  if (!awaiting || awaiting.kind !== "report") return;

  const lengthError = validateTextLength("reportText", text);
  if (lengthError) {
    await ctx.reply(lengthError);
    return; // stays in "report" awaiting state
  }

  await reviewAndReply(ctx, awaiting.taskId, text, true);
}

/**
 * Store voice/video evidence whether or not transcription succeeds.
 */
export async function handleReportMedia(
  ctx: BotContext,
  bot: Bot<BotContext>,
  fileId: string,
  kind: "voice" | "video",
  extension: string
): Promise<void> {
  const awaiting = ctx.session.awaiting;
  if (!awaiting || awaiting.kind !== "report") return;
  const userId = ctx.session.userId!;

  const localPath = await saveTelegramFile(bot, fileId, extension, "evidence");

  let transcript: string | undefined;
  try {
    transcript = await transcribeAudio(localPath);
  } catch (err) {
    // ASR is unimplemented in Release 1 (AsrNotConfiguredError, or the
    // "not implemented yet" error from services/asr.ts) — fall through and
    // store the evidence without a transcript rather than losing the file.
    log.warn({ err: (err as Error).message }, "transcription unavailable");
  }

  await addEvidence({
    userId,
    taskId: awaiting.taskId,
    kind,
    storagePath: localPath,
    transcript,
  });

  if (transcript) {
    await reviewAndReply(ctx, awaiting.taskId, transcript, false);
    return;
  }

  await ctx.reply(
    "Файл сохранён. Расшифровка сейчас недоступна. Опиши результат текстом или укажи прогресс вручную.",
    { reply_markup: reportProgressKeyboard(awaiting.taskId) }
  );
  // awaiting stays "report" with the same taskId, so the next text message
  // is picked up by handleReportText above.
}

async function reviewAndReply(ctx: BotContext, taskId: string, reportText: string, saveText: boolean): Promise<void> {
  const userId = ctx.session.userId!;
  const task = await getTaskById(userId, taskId);
  if (!task) {
    await ctx.reply("Не нашёл задачу для этого отчёта. Попробуй /today.");
    ctx.session.awaiting = undefined;
    return;
  }

  if (task.status === "done" || task.status === "partially_done") {
    ctx.session.awaiting = undefined;
    await ctx.reply("Этот отчёт уже учтён, статус задачи обновлён. /today покажет план.");
    return;
  }

  if (saveText) await saveTaskTextReport(userId, taskId, reportText);
  let review: Awaited<ReturnType<typeof reviewEvidence>>;
  try {
    review = await reviewEvidence(
      { taskTitle: task.title, taskEstimateMinutes: task.estimateMinutes, reportText },
      userId
    );
  } catch (err) {
    log.warn({ errorType: (err as Error).name, userId }, "AI evidence reviewer unavailable");
    ctx.session.awaiting = undefined;
    await ctx.reply("Отчёт сохранён. AI сейчас недоступен. Укажи, сколько удалось сделать.", {
      reply_markup: reportProgressKeyboard(taskId),
    });
    return;
  }
  const { output, tokensIn, tokensOut, costUsd } = review;
  await logAiCall({
    userId,
    role: "result_reviewer",
    input: { taskId, reportText },
    output,
    tokensIn,
    tokensOut,
    costUsd,
  });

  if (output.needs_clarification || output.completion_percent === null) {
    await ctx.reply(`${output.comment}\n\nМожешь уточнить, что именно сделано?`);
    return; // stay in "report" awaiting state for the clarification
  }

  ctx.session.awaiting = undefined;
  const percent = output.completion_percent; // non-null: guarded above
  await setReportedTaskProgress(userId, taskId, percent);

  await ctx.reply(
    `Оценка: ${percent}%.\n${output.comment}\n\n` +
      "Когда будешь готов подвести день — команда /evening."
  );
}

function reportProgressKeyboard(taskId: string): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  for (const percent of [0, 25, 50, 75, 100]) {
    keyboard.text(`${percent}%`, `report:progress:${percent}:${taskId}`);
  }
  return keyboard;
}

export async function handleReportProgress(ctx: BotContext, taskId: string, percent: number): Promise<void> {
  const task = await setReportedTaskProgress(ctx.session.userId!, taskId, percent);
  if (!task) {
    await ctx.reply("Открой задачу в /today, чтобы проверить отчёт и текущий статус.");
    return;
  }
  ctx.session.awaiting = undefined;
  await ctx.reply(`Записал: ${percent}%. Когда будешь готов подвести день — /evening.`);
}
