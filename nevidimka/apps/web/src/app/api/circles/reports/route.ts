import { NextRequest, NextResponse } from "next/server";
import { AiRateLimitExceededError } from "@nevidimka/ai";
import { changeReport, CircleAccessError, readCircleReports, readCircles } from "@nevidimka/db";
import { requireSession } from "@/lib/session";
import { storyLimit } from "../../story/entries/media";
import { circleId, readCircleJson } from "../command";
import { isoDay, validDay } from "../../../circles/period";
import { command, publication } from "./input";
import { reportUpload } from "./media";
import { teamInsights } from "./insights";

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
const invalid = () => reply({ message: "Проверь дату, текст и подтверждение." }, 400);
const messages: Record<string,string> = {
  circle_audience_changed: "Состав комнаты изменился. Обнови список и заново подтверди публикацию.",
  circle_report_day: "Выбери день с момента вступления до сегодняшнего дня.",
  circle_report_duplicate: "Отчёт за этот день уже есть. Обнови ленту.",
  circle_report_quota: "У тебя уже 200 МБ вложений в этой комнате. Можно отправить текст без файла.",
  circle_thread_full: "Обсуждение уже содержит 50 комментариев.",
};
function failure(e: unknown) {
  if (e instanceof CircleAccessError) {
    const message = messages[e.message];
    return message ? reply({ message },409) : reply({ message: "Комната или отчёт недоступны." },404);
  }
  return reply({ message: "Не удалось обновить отчёты. Проверь данные перед повтором." },500);
}

export async function GET(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const room = req.nextUrl.searchParams.get("roomId");
  const day = req.nextUrl.searchParams.get("day");
  if (!circleId(room) || !validDay(day) || day > isoDay(new Date())) return invalid();
  try {
    return reply(await readCircleReports(session.userId,room,day));
  } catch (e) { return failure(e); }
}

export async function POST(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const uid = session.userId;
  try {
    if (req.headers.get("content-type")?.startsWith("multipart/form-data")) {
      const length = Number(req.headers.get("content-length"));
      if (!Number.isSafeInteger(length) || length < 1 || length > storyLimit + 65536) {
        return reply({ message: "Нужен один файл до 20 МБ." },413);
      }
      const form = await req.formData().catch(() => null);
      const post = form && publication(form);
      if (!post) return invalid();
      const { file, ...data } = post;
      if (file) await readCircles(uid, data.roomId);
      const media = file && await reportUpload(file);
      if (file && !media) return reply({ message: "Не удалось прочитать файл. Подойдут JPEG, PNG, MP4 (H.264) или WebM до 20 МБ." },400);
      const id = await changeReport(uid,{ ...data, action: "publish", consent: true, file: media ?? undefined });
      return reply({ id },201);
    }
    const cmd = command(await readCircleJson(req));
    if (!cmd) return invalid();
    if (cmd.action !== "analyze") return reply({ id: await changeReport(uid,cmd) });
    if (cmd.day > isoDay(new Date())) return invalid();
    const book = await readCircleReports(uid,cmd.roomId,cmd.day);
    try {
      const insights = await teamInsights(uid,book,cmd.day,cmd.period);
      await readCircles(uid,cmd.roomId);
      return reply({ insights });
    } catch (e) {
      if (e instanceof CircleAccessError) return failure(e);
      if (e instanceof AiRateLimitExceededError) return reply({ message: e.message },429);
      return reply({ message: "AI-разбор сейчас недоступен. Итоги команды остаются на экране." },503);
    }
  } catch (e) { return failure(e); }
}
