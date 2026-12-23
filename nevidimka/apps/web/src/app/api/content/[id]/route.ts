import { NextRequest, NextResponse } from "next/server";
import {
  addContentVersion,
  cancelContentDraft,
  claimTextPublication,
  getActiveMission,
  getContentDraft,
  getContentVersion,
  getPublicationByDraftId,
  getUserById,
  listContentVersions,
  logAiCall,
  markPublicationFailed,
  markPublicationSent,
  setChosenVersion,
  setContentVersionPrivacyFlags,
} from "@nevidimka/db";
import { AiRateLimitExceededError, checkPrivacy } from "@nevidimka/ai";
import { validateTextLength, type ContentVersion } from "@nevidimka/shared-types";
import { formatChannelPost, sendChannelMessage, TelegramApiError } from "@nevidimka/telegram";
import { requireSession } from "@/lib/session";
import { dayNumberFor, todayInTimezone } from "@/lib/dates";

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const { id } = await params;

  const draft = await getContentDraft(session.userId, id);
  if (!draft) return NextResponse.json({ code: "NOT_FOUND" }, { status: 404 });

  const [versions, publication] = await Promise.all([
    listContentVersions(session.userId, id),
    getPublicationByDraftId(session.userId, id),
  ]);

  return NextResponse.json({ draft, versions, publication });
}

type ContentAction =
  | { action: "finalize"; text: string }
  | { action: "retry_privacy"; versionId: string }
  | { action: "publish"; versionId: string }
  | { action: "cancel" };

async function reviewFinalVersion(userId: string, version: ContentVersion): Promise<NextResponse> {
  if (Array.isArray(version.privacyFlags)) return NextResponse.json({ ok: true, version });

  try {
    const { output, tokensIn, tokensOut, costUsd } = await checkPrivacy({ text: version.text }, userId);
    await logAiCall({
      userId, role: "privacy_guard", input: { draftId: version.draftId, versionId: version.id },
      output, tokensIn, tokensOut, costUsd,
    });
    const reviewed = await setContentVersionPrivacyFlags(userId, version.id, output.flags);
    return NextResponse.json({ ok: true, version: reviewed });
  } catch (err) {
    if (err instanceof AiRateLimitExceededError) {
      return NextResponse.json(
        { code: "AI_RATE_LIMIT_EXCEEDED", message: err.message },
        { status: 429 }
      );
    }
    return NextResponse.json(
      { code: "PRIVACY_CHECK_FAILED", message: "Черновик сохранён. Проверка приватности не завершилась." },
      { status: 503 }
    );
  }
}

export async function POST(req: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const userId = session.userId;
  const { id: draftId } = await params;

  const body = (await req.json().catch(() => null)) as ContentAction | null;
  if (!body?.action) {
    return NextResponse.json({ code: "BAD_REQUEST", message: "missing action" }, { status: 400 });
  }

  switch (body.action) {
    case "finalize": {
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text) {
        return NextResponse.json({ code: "BAD_REQUEST", message: "text is required" }, { status: 400 });
      }
      const lengthError = validateTextLength("postSourceText", text);
      if (lengthError) {
        return NextResponse.json({ code: "TEXT_TOO_LONG", message: lengthError }, { status: 400 });
      }
      const draft = await getContentDraft(userId, draftId);
      if (draft?.status !== "ready_for_review") {
        return NextResponse.json({ code: "DRAFT_NOT_READY" }, { status: 409 });
      }
      const finalVersion = await addContentVersion({ userId, draftId, step: "final", text });
      if (!await setChosenVersion(userId, draftId, finalVersion.id)) {
        return NextResponse.json({ code: "DRAFT_NOT_READY" }, { status: 409 });
      }
      return reviewFinalVersion(userId, finalVersion);
    }

    case "retry_privacy":
    case "publish": {
      const draft = await getContentDraft(userId, draftId);
      if (!draft || !draft.chosenVersionId) {
        return NextResponse.json({ code: "DRAFT_NOT_READY" }, { status: 422 });
      }
      if (draft.status === "publishing" || draft.status === "published") {
        return NextResponse.json(
          {
            code: "ALREADY_PUBLISHING",
            message: "Публикация уже выполняется или уже завершена для этого черновика.",
          },
          { status: 409 }
        );
      }
      if (draft.status !== "ready_for_review") {
        return NextResponse.json({ code: "DRAFT_NOT_READY" }, { status: 409 });
      }
      if (body.versionId !== draft.chosenVersionId) {
        return NextResponse.json(
          { code: "VERSION_CHANGED", message: "Выбранная версия изменилась. Проверьте новый текст." },
          { status: 409 }
        );
      }
      const version = await getContentVersion(userId, draft.chosenVersionId);
      if (!version || version.step !== "final" || version.draftId !== draftId) {
        return NextResponse.json({ code: "VERSION_NOT_FOUND" }, { status: 404 });
      }
      if (body.action === "retry_privacy") return reviewFinalVersion(userId, version);
      if (!Array.isArray(version.privacyFlags)) {
        return NextResponse.json(
          { code: "PRIVACY_CHECK_REQUIRED", message: "Сначала завершите проверку приватности." },
          { status: 409 }
        );
      }

      const [user, mission] = await Promise.all([getUserById(userId), getActiveMission(userId)]);
      if (!user || !mission) {
        return NextResponse.json({ code: "USER_NOT_FOUND" }, { status: 404 });
      }
      const channelId = user.channelId ?? process.env.TELEGRAM_CHANNEL_ID;
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      if (!channelId || !botToken) {
        return NextResponse.json({ code: "CHANNEL_NOT_CONFIGURED" }, { status: 422 });
      }

      const today = todayInTimezone(user.timezone);
      const dayNumber = dayNumberFor(user.day0Date, today);
      const html = formatChannelPost({
        dayNumber,
        programLength: user.programLength,
        text: version.text,
      });

      const publication = await claimTextPublication({
        userId, draftId, contentVersionId: version.id, channelId, publishedHtml: html,
      });
      if (!publication) {
        return NextResponse.json(
          { code: "PUBLISH_CONFLICT", message: "Выбранная версия изменилась или публикация уже началась." },
          { status: 409 }
        );
      }

      let messageId: number;
      try {
        const result = await sendChannelMessage({ botToken }, channelId, html);
        messageId = result.messageId;
      } catch (err) {
        if (err instanceof TelegramApiError) {
          await markPublicationFailed(userId, publication.id, err.message);
          return NextResponse.json({ code: "PUBLISH_FAILED", message: err.message }, { status: 502 });
        }
        return NextResponse.json(
          { code: "PUBLISH_OUTCOME_UNKNOWN", message: "Не удалось подтвердить отправку. Проверьте канал." },
          { status: 502 }
        );
      }
      const sent = await markPublicationSent(userId, publication.id, messageId);
      return NextResponse.json({ ok: true, publication: sent });
    }

    case "cancel": {
      const draft = await cancelContentDraft(userId, draftId);
      if (!draft) {
        return NextResponse.json({ code: "DRAFT_NOT_READY" }, { status: 409 });
      }
      return NextResponse.json({ ok: true, draft });
    }

    default:
      return NextResponse.json({ code: "BAD_REQUEST", message: "unknown action" }, { status: 400 });
  }
}
