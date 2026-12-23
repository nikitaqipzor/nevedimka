import { NextRequest, NextResponse } from "next/server";
import { getOrCreateUser } from "@nevidimka/db";
import { validateInitData } from "@/lib/telegramAuth";
import { createSessionToken, getSession, SESSION_COOKIE_NAME } from "@/lib/session";
import { consumeReelCode, isPilotRequest } from "@/lib/reelPilot";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const pilot = !!process.env.REELS_PILOT_ORIGIN;
  if (pilot && (!isPilotRequest(req) || Number(req.headers.get("content-length")) > 16384))
    return new NextResponse(null, { status: 403 });
  const body = await req.json().catch(() => ({}) as Record<string, unknown>);
  const initData = typeof body.initData === "string" ? body.initData : "";
  const botToken = process.env.TELEGRAM_BOT_TOKEN;

  let telegramId: string;
  let firstName: string | undefined;
  let username: string | undefined;

  if (initData && botToken) {
    try {
      const parsed = validateInitData(initData, botToken);
      telegramId = String(parsed.user.id);
      firstName = parsed.user.first_name;
      username = parsed.user.username;
    } catch (err) {
      return NextResponse.json(
        { code: "AUTH_INVALID_INITDATA", message: (err as Error).message },
        { status: 401 }
      );
    }
  } else if (pilot) {
    if (initData) return new NextResponse(null, { status: 403 });
    const existing = await getSession();
    if (existing && existing.telegramId === process.env.OWNER_TELEGRAM_ID)
      return NextResponse.json({ ok: true, pilot: true });
    if (!(await consumeReelCode(body.code)))
      return NextResponse.json({ code: "REEL_PAIR" }, { status: 401 });
    telegramId = process.env.OWNER_TELEGRAM_ID!;
  } else if (
    process.env.NODE_ENV !== "production" &&
    process.env.ALLOW_DEV_AUTH === "true" &&
    process.env.OWNER_TELEGRAM_ID
  ) {
    // Local dev convenience: there is no Telegram host to supply initData
    // when testing in a plain browser tab. Never active in production, and
    // requires an explicit opt-in flag so a misconfigured NODE_ENV (e.g. an
    // unset value on staging) can't accidentally enable this bypass.
    telegramId = process.env.OWNER_TELEGRAM_ID;
  } else {
    return NextResponse.json(
      { code: "AUTH_INVALID_INITDATA", message: "initData required" },
      { status: 401 }
    );
  }

  if (pilot && telegramId !== process.env.OWNER_TELEGRAM_ID)
    return new NextResponse(null, { status: 403 });
  // The isolated database has a pre-provisioned owner. Its web role has no access to users.
  if (pilot && !process.env.REELS_PILOT_USER_ID) return new NextResponse(null, { status: 503 });
  const user = pilot ? { id: process.env.REELS_PILOT_USER_ID!, telegramId } :
    await getOrCreateUser({ telegramId, firstName, username });
  const token = await createSessionToken({ userId: user.id, telegramId: user.telegramId });

  const res = NextResponse.json(pilot ? { ok: true, pilot: true } : { ok: true, userId: user.id });
  const isProd = process.env.NODE_ENV === "production";
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    // The Mini App runs inside Telegram's webview as a cross-site iframe in
    // production, which requires SameSite=None (and therefore Secure). In
    // local dev (plain browser tab, likely http://localhost) that
    // combination would be rejected by the browser, so relax it.
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * (pilot ? 1 : 30),
  });
  return res;
}
