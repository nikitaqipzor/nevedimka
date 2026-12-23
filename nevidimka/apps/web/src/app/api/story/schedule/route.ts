import { NextResponse } from "next/server";
import { readStorySchedule, setStorySchedule } from "@nevidimka/db";
import { requireSession } from "@/lib/session";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  return NextResponse.json(await readStorySchedule(session.userId), { headers });
}

export async function POST(request: Request) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const body = request.headers.get("content-type")?.split(";")[0] === "application/json"
    ? await request.json().catch(() => null) : null;
  if (typeof body?.enabled !== "boolean" || Object.keys(body).length !== 1) {
    return NextResponse.json({ message: "Выбери режим монтажа." }, { status: 400, headers });
  }
  await setStorySchedule(session.userId, body.enabled);
  return NextResponse.json(await readStorySchedule(session.userId), { headers });
}
