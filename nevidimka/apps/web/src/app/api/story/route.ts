import { NextRequest, NextResponse } from "next/server";
import { getStorySources, getUserById, listStoryExports } from "@nevidimka/db";
import { requireSession } from "@/lib/session";
import { todayInTimezone } from "@/lib/dates";
import { buildStoryBook, storyId, validStoryDay } from "./book";

export async function GET(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const user = await getUserById(session.userId);
  if (!user) return NextResponse.json({ message: "Профиль не найден." }, { status: 404 });
  const today = todayInTimezone(user.timezone);
  const end = req.nextUrl.searchParams.get("date") ?? today;
  const mission = req.nextUrl.searchParams.get("mission");
  if (!validStoryDay(end, today) || (mission !== null && !storyId.test(mission))) {
    return NextResponse.json({ message: "Проверьте дату и цель." }, { status: 400 });
  }
  const [sources, jobs] = await Promise.all([
    getStorySources(user.id, end, user.timezone), listStoryExports(user.id, end),
  ]);
  if (mission && !sources.missions.some(m => m.id === mission)) {
    return NextResponse.json({ message: "Цель недоступна." }, { status: 404 });
  }
  return NextResponse.json(buildStoryBook(sources, today, end, mission, jobs),
    { headers: { "Cache-Control": "private, no-store" } });
}
