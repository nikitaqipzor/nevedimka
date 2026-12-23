import {
  addContentVersion,
  cancelContentDraft,
  claimTextPublication,
  createContentDraft,
  getActiveMission,
  getContentDraft,
  getContentVersion,
  getUserById,
  listContentVersions,
  listEvidencesForUser,
  logAiCall,
  markPublicationFailed,
  markPublicationSent,
  setChosenVersion,
  setContentVersionPrivacyFlags,
  updateDraftStatus,
} from "@nevidimka/db";
import { checkPrivacy, editText } from "@nevidimka/ai";
import { formatChannelPost, sendChannelMessage, TelegramApiError } from "@nevidimka/telegram";
import { validateTextLength, type ContentVersion, type ContentVersionStep } from "@nevidimka/shared-types";
import { postConfirmKeyboard, postPrivacyRetryKeyboard, postSourceKeyboard, postVersionsKeyboard } from "../keyboards.js";
import { dayNumberFor, todayInTimezone } from "../utils/dates.js";
import type { BotContext } from "../types.js";

function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? clean.slice(0, max) + "…" : clean;
}

export async function handlePostRequest(ctx: BotContext): Promise<void> {
  const userId = ctx.session.userId!;
  const evidences = await listEvidencesForUser(userId, 5);
  const options = evidences
    .filter((e) => e.rawText || e.transcript)
    .map((e) => ({ id: e.id, preview: truncate(e.rawText ?? e.transcript ?? "", 40) }));

  if (!options.length) {
    ctx.session.awaiting = { kind: "post_source_text" };
    await ctx.reply("Записей для поста пока нет. Напиши текст, из которого собрать пост:");
    return;
  }

  await ctx.reply("Из чего собрать пост?", { reply_markup: postSourceKeyboard(options) });
}

export async function handlePostSourceEvidence(ctx: BotContext, evidenceId: string): Promise<void> {
  const userId = ctx.session.userId!;
  const evidences = await listEvidencesForUser(userId, 20);
  const evidence = evidences.find((e) => e.id === evidenceId);
  const text = evidence?.rawText ?? evidence?.transcript;
  if (!text) {
    await ctx.reply("Не нашёл текст этой записи. Попробуй /post ещё раз.");
    return;
  }
  await startEditing(ctx, text, evidenceId);
}

export async function handlePostSourceNew(ctx: BotContext): Promise<void> {
  ctx.session.awaiting = { kind: "post_source_text" };
  await ctx.reply("Напиши текст, из которого собрать пост:");
}

export async function handlePostSourceText(ctx: BotContext, text: string): Promise<void> {
  const lengthError = validateTextLength("postSourceText", text);
  if (lengthError) {
    await ctx.reply(lengthError);
    return; // stays in "post_source_text" awaiting state
  }
  ctx.session.awaiting = undefined;
  await startEditing(ctx, text);
}

async function startEditing(ctx: BotContext, sourceText: string, sourceEvidenceId?: string): Promise<void> {
  const userId = ctx.session.userId!;
  await ctx.reply("Готовлю варианты текста…");

  const draft = await createContentDraft({ userId, sourceText, sourceEvidenceId });
  await addContentVersion({ userId, draftId: draft.id, step: "original", text: sourceText });
  await updateDraftStatus(userId, draft.id, "editing");

  const { output, tokensIn, tokensOut, costUsd } = await editText({ sourceText }, userId);
  await logAiCall({
    userId,
    role: "text_editor",
    input: { draftId: draft.id },
    output,
    tokensIn,
    tokensOut,
    costUsd,
  });

  await addContentVersion({ userId, draftId: draft.id, step: "gentle", text: output.gentle });
  await addContentVersion({ userId, draftId: draft.id, step: "structured", text: output.structured });
  await addContentVersion({ userId, draftId: draft.id, step: "short", text: output.short });
  await updateDraftStatus(userId, draft.id, "ready_for_review");

  await ctx.reply(
    `Бережная:\n${output.gentle}\n\n` +
      `Структурная:\n${output.structured}\n\n` +
      `Краткая:\n${output.short}\n\n` +
      "Выбери версию:",
    { reply_markup: postVersionsKeyboard(draft.id) }
  );
}

export async function handlePostPick(
  ctx: BotContext,
  step: ContentVersionStep | "custom",
  draftId: string
): Promise<void> {
  if (step === "custom") {
    ctx.session.awaiting = { kind: "post_custom_final", draftId };
    await ctx.reply("Пришли свою версию текста для публикации:");
    return;
  }
  const userId = ctx.session.userId!;
  const versions = await listContentVersions(userId, draftId);
  const chosen = versions.find((v) => v.step === step);
  if (!chosen) {
    await ctx.reply("Не нашёл эту версию. Попробуй /post ещё раз.");
    return;
  }
  await finalizeVersion(ctx, draftId, chosen.text);
}

export async function handlePostCustomFinalText(ctx: BotContext, text: string): Promise<void> {
  const awaiting = ctx.session.awaiting;
  if (!awaiting || awaiting.kind !== "post_custom_final") return;

  const lengthError = validateTextLength("postSourceText", text);
  if (lengthError) {
    await ctx.reply(lengthError);
    return; // stays in "post_custom_final" awaiting state
  }

  ctx.session.awaiting = undefined;
  await finalizeVersion(ctx, awaiting.draftId, text);
}

async function finalizeVersion(ctx: BotContext, draftId: string, text: string): Promise<void> {
  const userId = ctx.session.userId!;
  const draft = await getContentDraft(userId, draftId);
  if (draft?.status !== "ready_for_review") {
    await ctx.reply("Черновик недоступен для выбора версии.");
    return;
  }
  const version = await addContentVersion({ userId, draftId, step: "final", text });
  if (!await setChosenVersion(userId, draftId, version.id)) {
    await ctx.reply("Черновик недоступен для выбора версии.");
    return;
  }
  await reviewFinalVersion(ctx, version);
}

export async function handlePostRetryPrivacy(ctx: BotContext, versionId: string): Promise<void> {
  const userId = ctx.session.userId!;
  const version = await getContentVersion(userId, versionId);
  const draft = version && await getContentDraft(userId, version.draftId);
  if (!version || version.step !== "final" || draft?.status !== "ready_for_review" || draft.chosenVersionId !== version.id) {
    await ctx.reply("Этот текст больше не выбран. Выбери версию заново.");
    return;
  }
  await reviewFinalVersion(ctx, version);
}

async function reviewFinalVersion(ctx: BotContext, version: ContentVersion): Promise<void> {
  const userId = ctx.session.userId!;
  const { draftId, id: versionId, text } = version;
  let flags = version.privacyFlags;
  if (!Array.isArray(flags)) {
    try {
      const { output, tokensIn, tokensOut, costUsd } = await checkPrivacy({ text }, userId);
      await logAiCall({
        userId, role: "privacy_guard", input: { draftId, versionId }, output, tokensIn, tokensOut, costUsd,
      });
      await setContentVersionPrivacyFlags(userId, versionId, output.flags);
      flags = output.flags;
    } catch {
      await ctx.reply("Черновик сохранён. Проверка приватности не завершилась.", {
        reply_markup: postPrivacyRetryKeyboard(draftId, versionId),
      });
      return;
    }
  }

  const draft = await getContentDraft(userId, draftId);
  if (draft?.status !== "ready_for_review" || draft.chosenVersionId !== versionId) return;

  let warningsText = "";
  if (flags.length) {
    warningsText =
      "\n\n⚠ Возможные риски:\n" + flags.map((f) => `• ${f.note}: «${f.excerpt}»`).join("\n");
  }

  await ctx.reply(`Финальный текст:\n\n${text}${warningsText}`, {
    reply_markup: postConfirmKeyboard(draftId, versionId),
  });
}

export async function handlePostCancel(ctx: BotContext, draftId: string): Promise<void> {
  const userId = ctx.session.userId!;
  const cancelled = await cancelContentDraft(userId, draftId);
  await ctx.reply(cancelled ? "Публикация отменена. Черновик не отправлен." : "Этот черновик уже закрыт для отмены.");
  await ctx.editMessageReplyMarkup().catch(() => {});
}

export async function handlePostPublish(ctx: BotContext, versionId: string): Promise<void> {
  const userId = ctx.session.userId!;
  const [user, mission, version] = await Promise.all([
    getUserById(userId), getActiveMission(userId), getContentVersion(userId, versionId),
  ]);
  if (!user || !mission) {
    await ctx.reply("Профиль не найден.");
    return;
  }
  const channelId = user.channelId ?? process.env.TELEGRAM_CHANNEL_ID;
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!channelId || !botToken) {
    await ctx.reply("Канал не подключён. Настрой его в /settings или через TELEGRAM_CHANNEL_ID.");
    return;
  }

  const draft = version && await getContentDraft(userId, version.draftId);
  if (!version || version.step !== "final" || draft?.chosenVersionId !== version.id) {
    await ctx.reply("Этот текст больше не выбран. Выбери версию заново.");
    return;
  }

  if (draft.status !== "ready_for_review") {
    if (draft.status === "publishing") {
      await ctx.reply("Пост уже публикуется, подожди немного.");
    } else if (draft.status === "published") {
      await ctx.reply("Этот пост уже опубликован.");
    } else {
      await ctx.reply("Черновик недоступен для публикации. Попробуй собрать пост заново через /post.");
    }
    return;
  }

  const draftId = draft.id;
  if (!Array.isArray(version.privacyFlags)) {
    await ctx.reply("Сначала заверши проверку приватности.", {
      reply_markup: postPrivacyRetryKeyboard(draftId, version.id),
    });
    return;
  }

  const today = todayInTimezone(user.timezone);
  const dayNumber = dayNumberFor(user.day0Date, today);
  const html = formatChannelPost({ dayNumber, programLength: user.programLength, text: version.text });

  const publication = await claimTextPublication({
    userId,
    draftId,
    contentVersionId: version.id,
    channelId,
    publishedHtml: html,
  });
  if (!publication) {
    await ctx.reply("Выбранная версия изменилась или публикация уже началась.");
    return;
  }

  let messageId: number;
  try {
    const result = await sendChannelMessage({ botToken }, channelId, html);
    messageId = result.messageId;
  } catch (err) {
    if (err instanceof TelegramApiError) {
      await markPublicationFailed(userId, publication.id, err.message);
      await ctx.reply("Telegram отклонил публикацию. Черновик сохранён, можно нажать «Опубликовать» ещё раз.");
    } else {
      await ctx.reply("Не удалось подтвердить отправку. Проверь канал. Черновик сохранён.");
    }
    return;
  }
  await markPublicationSent(userId, publication.id, messageId);
  await ctx.reply("Опубликовано в канале. Сохранено как доказательство прогресса.");
  await ctx.editMessageReplyMarkup().catch(() => {});
}
