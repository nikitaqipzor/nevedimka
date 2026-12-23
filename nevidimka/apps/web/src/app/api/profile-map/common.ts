import { NextResponse } from "next/server";
import {
  PROFILE_MAP_CATEGORIES, type ProfileMapFact, type ProfileMapRef,
} from "@nevidimka/db";
import { requireSession } from "../../../lib/session";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export const invalid = () => json({
  code: "INVALID_PROFILE_MAP", message: "Проверь тему, текст и выбранные записи.",
}, 400);

export const stale = () => json({
  code: "STALE_PROFILE_MAP", message: "Запись изменилась или удалена. Обнови карту и проверь выбор.",
}, 409);

export async function withProfileSession(action: (userId: string) => Promise<NextResponse>) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  try {
    return await action(session.userId);
  } catch {
    return json({ code: "PROFILE_MAP_ERROR", message: "Карта временно недоступна. Попробуй ещё раз." }, 503);
  }
}

type Body = Record<string, unknown>;
function isObject(value: unknown): value is Body {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export async function readBody(request: Request, keys: string[]): Promise<Body | null> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json") ||
    Number(request.headers.get("content-length")) > 8192) return null;
  const body: unknown = await request.json().catch(() => null);
  return isObject(body) && Object.keys(body).every((key) => keys.includes(key)) ? body : null;
}

export function readFact(body: Body): ProfileMapFact | null {
  const category = PROFILE_MAP_CATEGORIES.find((value) => value === body.category);
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!category || !text || text.length > 600 || text.includes("\0")) return null;
  return { category, text };
}

export function readRef(body: Body): ProfileMapRef | null {
  const { id, revision } = body;
  if (typeof id !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) ||
    typeof revision !== "number" || !Number.isInteger(revision) || revision < 1 || revision >= 2147483647) return null;
  return { id, revision };
}

export function readSources(value: unknown): ProfileMapRef[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8) return null;
  const refs: ProfileMapRef[] = [];
  for (const item of value) {
    if (!isObject(item) || Object.keys(item).length !== 2) return null;
    const ref = readRef(item);
    if (!ref || refs.some((other) => other.id === ref.id)) return null;
    refs.push(ref);
  }
  return refs;
}
