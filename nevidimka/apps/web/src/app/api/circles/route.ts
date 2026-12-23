import { NextRequest, NextResponse } from "next/server";
import { changeCircle, CircleAccessError, readCircles, type CircleReply } from "@nevidimka/db";
import { features } from "@/lib/features";
import { requireSession } from "@/lib/session";
import { circleId, readCommand } from "./command";

const messages: Record<string, string> = {
  circle_denied: "Комната или действие недоступны. Обнови список комнат.",
  circle_invalid: "Приглашение недействительно. Попроси новый код у владельца.",
  circle_limit: "Можно состоять в восьми комнатах. Сначала выйди из одной.",
  circle_member: "Ты уже в этой комнате.",
  circle_full: "Все восемь мест заняты.",
  circle_name: "Этот псевдоним занят. Выбери другой.",
  circle_tasks: "В комнате уже 24 задания. Убери завершённое, чтобы добавить новое.",
  circle_wait: "Сначала дождись согласия напарника.",
  circle_done: "Результат уже достигнут. Обнови комнату.",
  circle_reward: "Подарок доступен только за выполненное задание другому участнику.",
  circle_duplicate: "Ты уже подарил награду за это достижение.",
};

function json(value: unknown, status = 200) {
  return NextResponse.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
}

function visibleCircle(data: CircleReply): CircleReply {
  const { room } = data;
  if (!room) return data;
  return { ...data, room: {
    ...room,
    members: features.game ? room.members : room.members.map(m => ({ ...m, avatar: null })),
    visits: features.game ? room.visits : [],
    activities: room.activities.filter(a => features.education || a.kind !== "lesson")
      .map(a => features.game ? a : { ...a, gifts: [] }),
  } };
}

function failure(error: unknown) {
  if (error instanceof CircleAccessError && Object.hasOwn(messages, error.message)) {
    const code = error.message;
    return json({ code, message: messages[code] }, code === "circle_denied" || code === "circle_invalid" ? 404 : 409);
  }
  return json({ message: "Не удалось обновить комнату. Проверь результат перед повтором." }, 500);
}

export async function GET(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const roomId = req.nextUrl.searchParams.get("roomId") ?? undefined;
  if (roomId !== undefined && !circleId(roomId)) return json({ message: "Проверь адрес комнаты." }, 400);
  try {
    return json(visibleCircle(await readCircles(session.userId, roomId)));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const command = await readCommand(req);
  if (!command) return json({ message: "Проверь введённые данные и обязательные подтверждения." }, 400);
  try {
    if (!features.game && ["avatar", "gift", "visit"].includes(command.action)) {
      return json({ code: "GAME_PAUSED", message: "Игра временно отключена." }, 409);
    }
    if (!features.education) {
      const paused = () => json({ code: "LESSONS_PAUSED", message: "Уроки временно отключены." }, 409);
      if (command.action === "start" && command.kind === "lesson") return paused();
      // Older clients can still send a step or discard with just the saved activity ID.
      if ("activityId" in command) {
        const { room } = await readCircles(session.userId, command.roomId);
        if (room?.activities.some(a => a.id === command.activityId && a.kind === "lesson")) return paused();
      }
    }
    return json(visibleCircle(await changeCircle(session.userId, command)));
  } catch (error) {
    return failure(error);
  }
}
