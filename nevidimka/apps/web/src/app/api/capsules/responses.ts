import { NextResponse } from "next/server";
import { requireSession } from "@/lib/session";

export type CapsuleParams = { params: Promise<{ id: string }> };
export const validId = (id: unknown): id is string =>
  typeof id === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id);

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function unavailable() {
  return json({ message: "Капсула недоступна." }, 404);
}

export async function withOwner(run: (userId: string) => Promise<Response>): Promise<Response> {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  try {
    return await run(session.userId);
  } catch {
    return json({ message: "Не удалось связаться с хранилищем капсул. Попробуйте ещё раз." }, 503);
  }
}
