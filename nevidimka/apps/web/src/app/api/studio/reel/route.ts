import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/session";
import {
  readReel,
  saveReel,
  cancelReel,
  listReels,
  reelMedia,
  reelDigest,
  type ReelPlan,
  type ReelFile,
} from "@nevidimka/db";
import { shotLimit, uploadLimit, wordCount } from "@/lib/reelPlan";
import { voiceStory } from "./voice";
import { isPilotRequest } from "@/lib/reelPilot";

export const runtime = "nodejs";
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const digest = /^[a-f0-9]{64}$/;
const headers = { "Cache-Control": "private, no-store" };
const fail = (message: string, status = 400) => NextResponse.json({ message }, { status, headers });
const json = (value: unknown) => NextResponse.json(value, { headers });
function guard(req: Request) {
  if (process.env.REELS_PILOT_ORIGIN) return isPilotRequest(req) && req.headers.get("x-reel") === "local";
  const host = req.headers.get("host");
  return (
    process.env.NODE_ENV === "development" &&
    host &&
    /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) &&
    req.headers.get("x-reel") === "local" &&
    (req.method === "GET" || req.headers.get("origin") === "http://" + host)
  );
}
function problem(err: unknown) {
  const code = err instanceof Error ? err.message : "";
  if (/^revoked:[,\d]*$/.test(code))
    return fail("Доступ к записи отозван. Недоступные сцены — " + (code.slice(8) || "проверь выбранные записи"), 410);
  if (code === "quota") return fail("Превышен лимит файлов или доступного места.", 413);
  if (code === "conflict")
    return fail("Во второй вкладке есть более новая версия. Обнови страницу перед изменениями.", 409);
  if (code === "attempts") return fail("Три попытки исчерпаны. Проверь материалы и измени план.", 409);
  if (code === "media")
    return fail("Файл недоступен или не соответствует формату. Проверь выбранные материалы.", 422);
  if (code === "invalid" || err instanceof SyntaxError || err instanceof TypeError)
    return fail("Проверь текст, кадры и время обрезки.");
  return fail("Не удалось прочитать или сохранить версию.", 503);
}

export async function GET(req: Request) {
  if (!guard(req)) return new NextResponse(null, { status: 404 });
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const user = session.userId;
  const q = new URL(req.url).searchParams;
  const id = q.get("id") || undefined;
  const part = q.get("part");
  if (id && !uuid.test(id)) return fail("Версия недоступна.", 404);
  try {
    if (part === "history") return json(await listReels(user));
    if (part) {
      if (!id || !(part === "output" || digest.test(part))) return fail("Файл недоступен.", 404);
      const file = await reelMedia(user, id, part);
      if (!file) return fail("Файл недоступен.", 404);
      return new NextResponse(new Uint8Array(file.bytes), {
        headers: {
          ...headers,
          "Content-Type": file.mime,
          "X-Content-Type-Options": "nosniff",
          "Content-Disposition": "attachment",
        },
      });
    }
    const row = await readReel(user, id);
    if (id && !row) return fail("Версия недоступна.", 404);
    return json(row ?? null);
  } catch (e) {
    return problem(e);
  }
}

function invalid(): never {
  throw Error("invalid");
}
function str(value: unknown, max: number) {
  if (typeof value !== "string" || value.length > max || value.includes("\0")) invalid();
  return value;
}
function range(value: unknown, min: number, max: number) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) invalid();
  return value;
}
function actualType(b: Buffer, mime: string) {
  const tag = b.toString("ascii", 0, 4);
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return "image/jpeg";
  if (b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "image/png";
  if (tag === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (tag === "RIFF" && b.toString("ascii", 8, 12) === "WAVE") return "audio/wav";
  if (b.toString("ascii", 4, 8) === "ftyp") return mime.startsWith("audio/") ? "audio/mp4" : "video/mp4";
  if (b.subarray(0, 4).toString("hex") === "1a45dfa3") return mime.startsWith("audio/") ? "audio/webm" : "video/webm";
  if (tag === "OggS") return "audio/ogg";
  if (tag.startsWith("ID3") || (b[0] === 255 && (b[1] & 224) === 224)) return "audio/mpeg";
  throw Error("media");
}

export async function POST(req: Request) {
  if (!guard(req)) return new NextResponse(null, { status: 404 });
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const length = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length <= 0 || length > uploadLimit + 1024 * 1024)
    return fail("Лимит — 150 МБ.", 413);
  try {
    const form = await req.formData();
    const action = form.get("action");
    const base = form.get("base") || null;
    if (base !== null && (typeof base !== "string" || !uuid.test(base))) invalid();
    if (action === "cancel" && base) return json({ ok: await cancelReel(session.userId, base) });
    if (action === "transcribe" && base) {
      const result = await voiceStory(session.userId, base);
      if (result.message) return fail(result.message, 422);
      return json(result);
    }
    if (action !== "save" && action !== "render") invalid();
    const input = JSON.parse(str(form.get("plan"), 100000));
    const enqueue = action === "render";
    if (enqueue && existsSync(join(tmpdir(), "nevidimka-reels-v1", "paused")))
      return fail("Новые сборки временно остановлены. Правки сохраняются.", 503);
    const files = new Map<string, ReelFile>();
    async function asset(value: FormDataEntryValue | null) {
      if (typeof value === "string" && digest.test(value)) return value;
      if (!(value instanceof File) || !value.size) throw Error("media");
      const bytes = Buffer.from(await value.arrayBuffer());
      const key = reelDigest(bytes);
      files.set(key, { bytes, mime: actualType(bytes, value.type) });
      return key;
    }
    const shots = form.getAll("shot");
    if (
      shots.length > shotLimit ||
      !Array.isArray(input.labels) ||
      shots.length !== input.labels.length ||
      !Array.isArray(input.scenes) ||
      input.scenes.length > 32 ||
      !Array.isArray(input.facts) ||
      input.facts.length > 50 ||
      !["Pavel", "Irina", "record"].includes(input.speaker) ||
      ![1280, 1920].includes(input.height)
    )
      invalid();
    const assets = [];
    for (const file of shots) assets.push(await asset(file));
    const voice = form.has("voice") ? await asset(form.get("voice")) : null;
    const music = form.get("music") === "auto" ? "auto" : form.has("music") ? await asset(form.get("music")) : null;
    const facts: ReelPlan["facts"] = input.facts.map((f: Record<string, unknown>) => {
      const id = str(f.id, 36),
        source = str(f.source, 12);
      if (!uuid.test(id) || !["entry", "report", "task", "plan"].includes(source)) invalid();
      const shot = f.shot === undefined ? undefined : range(f.shot, 0, assets.length - 1);
      if (shot !== undefined && !Number.isInteger(shot)) invalid();
      return { id, source, text: str(f.text, 12000), shot };
    });
    const scenes: ReelPlan["scenes"] = input.scenes.map((s: Record<string, unknown>) => {
      const text = str(s.text, 500);
      const shot = range(s.shot, 0, assets.length - 1);
      const start = s.start === undefined ? undefined : range(s.start, 0, 90);
      const end = s.end === undefined ? undefined : range(s.end, 0.1, 90);
      if (
        !Number.isInteger(shot) ||
        (end !== undefined && end <= (start || 0)) ||
        (enqueue && !/[\p{L}\p{N}]/u.test(text))
      )
        invalid();
      const source = s.source === undefined ? undefined : str(s.source, 36);
      if (source && !["manual", "notes", "title", "demo"].includes(source) && !facts.some((f) => f.id === source))
        invalid();
      return {
        text,
        shot,
        start,
        end,
        source,
        manual: s.manual === true,
        focus: s.focus === undefined ? undefined : range(s.focus, 0, 1),
      };
    });
    const script = scenes.map((s) => s.text).join(" ");
    if (
      enqueue &&
      (!scenes.length ||
        !shots.length ||
        wordCount(script) > 160 ||
        script.length > 2000 ||
        (input.speaker === "record" && !voice))
    )
      invalid();
    const plan: ReelPlan = {
      schema: 1,
      title: str(input.title, 240),
      notes: str(input.notes, 6000),
      caption: str(input.caption, 500),
      facts,
      labels: input.labels.map((v: unknown) => str(v, 100)),
      assets,
      scenes,
      voice,
      music,
      speaker: input.speaker,
      demo: input.demo === true,
      height: input.height,
      delay: range(input.delay, -500, 500),
    };
    const result = await saveReel(session.userId, plan, files, base, enqueue);
    return json(result);
  } catch (e) {
    return problem(e);
  }
}
