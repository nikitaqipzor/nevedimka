import { NextRequest, NextResponse } from "next/server";
import { execFile } from "node:child_process";
import sharp from "sharp";
import { createStudioUpload, getUserById, listStudioDeliveries, readSocialMediaSettings, type StudioUploadInput } from "@nevidimka/db";
import { socialDestinations } from "@nevidimka/shared-types";
import { verifyChannelAccess } from "@nevidimka/telegram";
import { requireSession } from "@/lib/session";

type Platform = StudioUploadInput["platforms"][number];
const limit = 20 * 1024 * 1024;
const error = (message: string, status = 400) => NextResponse.json({ message }, { status });

async function available(userId: string, telegramId: string) {
  const user = await getUserById(userId);
  const platforms: Platform[] = [];
  const profiles:Partial<Record<Platform,string>>={};
  if (user?.channelId && process.env.TELEGRAM_BOT_TOKEN) {platforms.push("telegram");profiles.telegram="…"+String(user.channelId).slice(-4);}
  if (telegramId === process.env.SOCIAL_OWNER_TELEGRAM_ID?.trim() && readSocialMediaSettings(process.env)) {
    for (const dest of socialDestinations(process.env)) {
      const {platform}=dest;
      if (platform === "instagram" || platform === "threads")  {platforms.push(platform);profiles[platform]="…"+dest.accountId.slice(-4);}
    }
  }
  return { platforms, profiles, channelId: user?.channelId };
}

export async function GET() {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const { platforms,profiles } = await available(session.userId, session.telegramId);
  return NextResponse.json({ platforms, profiles, deliveries: await listStudioDeliveries(session.userId) },
    { headers: { "Cache-Control": "private, no-store" } });
}

function validVideo(bytes: Buffer): Promise<boolean> {
  if (bytes.toString("ascii", 4, 8) !== "ftyp") return Promise.resolve(false);
  return new Promise(resolve => {
    const probe = execFile("ffprobe", ["-v", "error", "-protocol_whitelist", "pipe", "-f", "mov",
      "-select_streams", "v:0", "-show_entries", "stream=codec_name", "-of", "csv=p=0", "pipe:0"],
      { timeout: 10000, windowsHide: true }, (err, out) => resolve(!err && out.trim() === "h264"));
    probe.stdin?.on("error", () => resolve(false));
    probe.stdin?.end(bytes);
  });
}

export async function POST(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const length = Number(req.headers.get("content-length"));
  if (!length || length > limit + 65536) return error("Максимальный размер файла — 20 МБ.", 413);
  const form = await req.formData().catch(() => null);
  if(form?.has("reelVersion"))return error("Доставка Reels закрыта до проверки площадки.",403);
  const file = form?.get("file");
  const id = form?.get("id");
  const caption = form?.get("caption") ?? "";
  const selected = form?.getAll("platforms") ?? [];
  if (typeof id !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)
      || typeof caption !== "string" || caption.length > 500 || caption.includes("\0")
      || !(file instanceof File) || !file.size || file.size > limit) return error("Проверьте файл и подпись.");
  const { platforms, channelId } = await available(session.userId, session.telegramId);
  const targets = platforms.filter(p => selected.includes(p));
  if (!targets.length || targets.length !== selected.length) return error("Площадка недоступна.", 403);
  const channel = targets.includes("telegram") ? channelId : null;
  if (channel && !(await verifyChannelAccess(channel, session.telegramId, process.env).catch(() => false))) {
    return error("Не удалось подтвердить права на канал.", 403);
  }
  const input = Buffer.from(await file.arrayBuffer());
  let bytes: Buffer;
  let mime: string;
  if (file.type === "video/mp4" && await validVideo(input)) {
    bytes = input;
    mime = file.type;
  } else if (["image/jpeg", "image/png"].includes(file.type)) {
    try {
      const image = sharp(input, { limitInputPixels: 40000000 });
      const info = await image.metadata();
      if (file.type !== "image/" + info.format) return error("Формат фото не совпадает.");
      if (targets.includes("instagram") && info.width && info.height) {
        const ratio = (info.orientation ?? 1) >= 5 ? info.height / info.width : info.width / info.height;
        if (ratio < 0.8 || ratio > 1.91) return error("Для Instagram выберите фото от 4:5 до 1,91:1.");
      }
      bytes = await image.rotate().resize({ width: 1920, height: 1920, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#fff" }).jpeg({ quality: 92 }).toBuffer();
      mime = "image/jpeg";
    } catch { return error("Не удалось прочитать фото."); }
  } else return error("Нужен JPEG, PNG или MP4 с видео H.264.");
  try {
    await createStudioUpload(session.userId, { id, caption: caption.trim(), platforms: targets, channelId: channel ?? null, mime, bytes });
  } catch (err) {
    if (err instanceof Error && err.message === "STUDIO_UPLOAD_CONFLICT") return error("Идентификатор уже использован.", 409);
    throw err;
  }
  return NextResponse.json({ ok: true }, { status: 202 });
}
