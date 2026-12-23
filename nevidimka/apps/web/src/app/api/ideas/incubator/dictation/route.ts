import { AiRateLimitExceededError, assertAiRateLimit } from "@nevidimka/ai";
import { logAiCall } from "@nevidimka/db";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/session";
import { decodeRecording, DictationError, transcribeRecording } from "./transcribe";

export const runtime = "nodejs";

const pending = new Set<string>();

function reply(status: number, data: { message: string } | { text: string }) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const { userId } = session;
  if (pending.has(userId) || pending.size >= 3) {
    return reply(429, { message: "Распознавание занято. Попробуй ещё раз через минуту." });
  }
  pending.add(userId);
  try {
    await assertAiRateLimit(userId);
    const wav = await decodeRecording(req);
    await logAiCall({ userId, role: "strategist", input: { feature: "idea_dictation" }, output: { requested: true } });
    const text = (await transcribeRecording(wav)).trim();
    if (!text) return reply(422, { message: "Не слышно речи. Попробуй записать ещё раз ближе к микрофону." });
    return reply(200, { text });
  } catch (error) {
    if (error instanceof DictationError) return reply(error.status, { message: error.message });
    if (error instanceof AiRateLimitExceededError) return reply(429, { message: error.message });
    return reply(503, { message: "Распознавание недоступно. Повтори позже или введи текст с клавиатуры." });
  } finally {
    pending.delete(userId);
  }
}
