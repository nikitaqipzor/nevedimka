import { NextResponse } from "next/server";
import { applyStoryCut, getStorySources, getUserById, queueStoryExport, queueDocumentaries, storyProgram } from "@nevidimka/db";
import { AiRateLimitExceededError } from "@nevidimka/ai";
import { directStory } from "./director";
import { requireSession } from "@/lib/session";
import { todayInTimezone } from "@/lib/dates";
import { makeStoryFilm, validStoryDay } from "../book";

export async function POST(req: Request) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const length = Number(req.headers.get("content-length"));
  if (!length || length > 24576) return NextResponse.json({ message: "Проверьте запрос." }, { status: 400 });
  const body = await req.json().catch(() => null);
  const user = await getUserById(session.userId);
  if (!user) return NextResponse.json({ message: "Профиль не найден." }, { status: 404 });
  if (!validStoryDay(body?.date, todayInTimezone(user.timezone)) ||
      !["month", "documentary"].includes(body.kind) || typeof body.fingerprint !== "string" ||
      (body.action !== undefined && !["direct", "render", "series"].includes(body.action))) {
    return NextResponse.json({ message: "Проверьте период и формат." }, { status: 400 });
  }
  const sources = await getStorySources(user.id, body.date, user.timezone);
  if (body.action === "series") {
    const program = storyProgram(sources.items, body.date);
    if (body.kind !== "documentary" || typeof body.direction !== "string" || body.cut !== undefined) {
      return NextResponse.json({message:"Проверьте направление фильма."}, {status:400});
    }
    if (body.fingerprint !== program.fingerprint) {
      return NextResponse.json({message:"Материалы изменились. Обновите список фильмов."}, {status:409});
    }
    if (body.direction !== "all") program.tracks = program.tracks.filter(t=>t.key===body.direction);
    if (!program.tracks.length) return NextResponse.json({message:"Для фильма пока мало материала."}, {status:400});
    const job = await queueDocumentaries(user.id,program);
    if (!job) return NextResponse.json({message:"Уже идёт монтаж. Дождитесь его завершения."}, {status:409});
    return NextResponse.json(job,{status:job.status==="ready"?200:202,headers:{"Cache-Control":"private, no-store"}});
  }
  const film = makeStoryFilm(sources.items, body.date, body.kind);
  if (!film.days || film.fingerprint !== body.fingerprint) {
    return NextResponse.json({ message: "Записи изменились. Проверьте сценарий ещё раз." }, { status: 409 });
  }
  const version = body.cut === undefined ? film : applyStoryCut(film, body.cut);
  if (!version) return NextResponse.json({ message: "Проверьте выбранные сцены, текст и начало фрагментов." }, { status: 400 });
  if (body.action === "direct") {
    if (body.consent !== true) return NextResponse.json({ message: "Подтвердите обработку текста." }, { status: 400 });
    try {
      const edits = await directStory(user.id, version);
      if (edits) return NextResponse.json({ edits }, { headers: { "Cache-Control": "private, no-store" } });
    } catch (err) {
      if (err instanceof AiRateLimitExceededError) {
        return NextResponse.json({ message: "Лимит AI исчерпан. Локальный сценарий доступен." }, { status: 429 });
      }
    }
    return NextResponse.json({ message: "AI не подготовил сценарий. Ваши правки сохранены на экране." }, { status: 503 });
  }
  const job = await queueStoryExport(user.id, body.kind, body.date, version.fingerprint, version.scenes);
  if (!job) return NextResponse.json({ message: "Дождитесь предыдущего монтажа." }, { status: 409 });
  return NextResponse.json(job, { status: job.status === "ready" ? 200 : 202 });
}
