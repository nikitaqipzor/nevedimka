import { NextResponse } from "next/server";
import { createStoryEntry, getUserById } from "@nevidimka/db";
import { todayInTimezone } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { storyId, validStoryDay } from "../book";
import { normalizeStoryMedia, storyLimit } from "./media";
import { transcribeStory } from "./transcribe";

const error = (message: string, status = 400) => NextResponse.json({ message }, { status });

export async function POST(req: Request) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const length = Number(req.headers.get("content-length"));
  if (!length || length > storyLimit + 65536) return error("Размер файла до 20 МБ.", 413);
  const user = await getUserById(session.userId);
  if (!user) return error("Профиль не найден.", 404);
  const form = await req.formData().catch(() => null);
  const day = form?.get("date");
  const note = form?.get("text") ?? "";
  const missionId = form?.get("mission") ?? null;
  const file = form?.get("file");
  if (!form || !validStoryDay(day, todayInTimezone(user.timezone)) || typeof note !== "string" ||
      note.length > 3000 || note.includes("\0") || (!note.trim() && !file) ||
      (missionId !== null && (typeof missionId !== "string" || !storyId.test(missionId))) ||
      form.getAll("file").length > 1 || (file !== null && !(file instanceof File))) {
    return error("Укажите день, добавьте запись до 3000 знаков или один файл.");
  }
  const media = file ? await normalizeStoryMedia(file) : null;
  if (file && !media) return error("Не удалось прочитать файл. Нужны JPEG, PNG, MP4 (H.264), WebM или аудио до 20 МБ.");
  let text = note.trim();
  let notice = "";
  if (media?.mime.startsWith("audio/") && form.get("transcribe") !== "off") {
    const transcript = await transcribeStory(media);
    if (transcript) {
      const combined = [text, transcript].filter(Boolean).join("\n");
      text = combined.slice(0, 3000);
      notice = combined.length > 3000 ? "Текст ограничен 3000 знаками. Аудио сохранено полностью."
        : "Проверьте автоматическую расшифровку перед монтажом.";
    } else notice = "Не удалось распознать голос. Аудио сохранено полностью.";
  }
  const id = await createStoryEntry(user.id, { day, missionId, text, media });
  if (!id) return error("Цель недоступна.", 404);
  return NextResponse.json({ id, notice }, { status: 201 });
}
