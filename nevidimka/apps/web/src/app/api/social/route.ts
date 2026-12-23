import { NextRequest, NextResponse } from "next/server";
import {
  enqueueSocialDeliveries, getContentDraft, getContentVersion,
  getPublicationByVideoAssetId, getVideoAsset, getVideoRender, listSocialDeliveries,
  readSocialMediaSettings,
  type SocialPlatform, type SocialSourceKind,
} from "@nevidimka/db";
import { socialDestinations } from "@nevidimka/shared-types";
import { requireSession } from "@/lib/session";

const platforms: SocialPlatform[] = ["instagram", "x", "threads"];
const idPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const noVideo = "Финальный ролик станет доступен здесь после публикации в Telegram.";
const requiresReview = "Сохраните финальный текст и завершите проверку приватности.";

function readSource(req: NextRequest): { kind: SocialSourceKind; id: string } | null {
  const kind = req.nextUrl.searchParams.get("kind");
  const id = req.nextUrl.searchParams.get("id");
  return (kind === "text" || kind === "video") && id && idPattern.test(id) ? { kind, id } : null;
}

async function loadSource(userId: string, kind: SocialSourceKind, id: string) {
  if (kind === "text") {
    const draft = await getContentDraft(userId, id);
    if (!draft) return null;
    const canPublish = draft.status === "ready_for_review" || draft.status === "published";
    const version = canPublish && draft.chosenVersionId ? await getContentVersion(userId, draft.chosenVersionId) : null;
    if (!version || version.draftId !== id || version.step !== "final" || !Array.isArray(version.privacyFlags)) {
      return { preview: null, reason: requiresReview };
    }
    return { preview: { text: version.text, revision: version.id } };
  }

  const asset = await getVideoAsset(userId, id);
  if (!asset) return null;
  if (asset.status !== "published") return { preview: null, reason: noVideo };
  const publication = await getPublicationByVideoAssetId(userId, id);
  if (!publication?.videoRenderId || !["published", "edited"].includes(publication.status)) {
    return { preview: null, reason: noVideo };
  }
  const render = await getVideoRender(userId, publication.videoRenderId);
  const caption = publication.publishedHtml.match(/^<b>(День \d+(?: из \d+)?)<\/b>$/u)?.[1];
  if (render?.kind !== "final" || render.videoAssetId !== id || !caption) return { preview: null, reason: noVideo };
  return { preview: { revision: render.id, text: caption, videoUrl: `/api/video/${id}/file?variant=final&render=${render.id}` } };
}

function platformReason(platform: SocialPlatform, kind: SocialSourceKind, source: NonNullable<Awaited<ReturnType<typeof loadSource>>>, owner: boolean) {
  if (!owner || !socialDestinations(process.env).some((destination) => destination.platform === platform)) {
    return "Аккаунт не подключён.";
  }
  if (platform === "instagram" && kind === "text") return "Для Instagram нужен ролик.";
  if (platform === "x" && kind === "video") return "Для X пока доступны текстовые посты.";
  if (!source.preview) return source.reason;
  if (kind === "video" && !readSocialMediaSettings(process.env)) return "Выдача видео для площадки не настроена.";
  if (platform === "threads" && [...source.preview.text].length > 500) return "Текст для Threads должен быть не длиннее 500 символов.";
}

export async function GET(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const source = readSource(req);
  if (!source) return NextResponse.json({ code: "BAD_REQUEST" }, { status: 400 });
  const { kind, id } = source;
  const snapshot = await loadSource(session.userId, kind, id);
  if (!snapshot) return NextResponse.json({ code: "NOT_FOUND" }, { status: 404 });
  const owner = session.telegramId === process.env.SOCIAL_OWNER_TELEGRAM_ID?.trim();
  const jobs = owner ? await listSocialDeliveries(session.userId, kind, id) : [];
  const options = platforms.map((platform) => {
    const job = jobs.find((delivery) => delivery.platform === platform);
    const reason = platformReason(platform, kind, snapshot, owner);
    return { platform, enabled: !reason && !job, reason: job ? undefined : reason, status: job?.status };
  });
  return NextResponse.json({ options, preview: snapshot.preview });
}

export async function POST(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  if (session.telegramId !== process.env.SOCIAL_OWNER_TELEGRAM_ID?.trim()) {
    return NextResponse.json({ code: "NOT_CONFIGURED" }, { status: 403 });
  }
  const source = readSource(req);
  const body = await req.json().catch(() => null);
  if (!source || !Array.isArray(body?.platforms) || !body.platforms.length || body.platforms.length > platforms.length ||
    !body.platforms.every((platform: SocialPlatform) => platforms.includes(platform)) || typeof body.revision !== "string") {
    return NextResponse.json({ code: "BAD_REQUEST" }, { status: 400 });
  }
  const { kind, id } = source;
  const snapshot = await loadSource(session.userId, kind, id);
  if (!snapshot) return NextResponse.json({ code: "NOT_FOUND" }, { status: 404 });
  if (!snapshot.preview || body.revision !== snapshot.preview.revision) {
    return NextResponse.json({ code: "VERSION_CHANGED", message: "Проверьте текущую версию и подтвердите ещё раз." }, { status: 409 });
  }
  const selected = [...new Set<SocialPlatform>(body.platforms)];
  for (const platform of selected) {
    const reason = platformReason(platform, kind, snapshot, true);
    if (reason) return NextResponse.json({ code: "DESTINATION_UNAVAILABLE", message: reason }, { status: 422 });
  }
  const enqueued = await enqueueSocialDeliveries(session.userId, {
    sourceKind: kind, sourceId: id, revisionId: snapshot.preview.revision, platforms: selected, text: snapshot.preview.text,
  });
  if (!enqueued) return NextResponse.json({ code: "VERSION_CHANGED", message: "Версия изменилась. Подтвердите её ещё раз." }, { status: 409 });
  return NextResponse.json({ ok: true }, { status: 202 });
}
