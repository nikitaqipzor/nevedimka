import type { CircleCommand } from "@nevidimka/db";

export function circleId(value: unknown): value is string {
  return typeof value === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(value);
}

function label(value: unknown, limit: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.normalize("NFC").trim();
  if (!clean || clean.length > limit || /[\p{Cc}\p{Cs}\p{Cf}]/u.test(clean)) return null;
  return clean;
}

export function circleCommand(body: unknown): CircleCommand | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { action, roomId, memberId, activityId, kind, target, lesson, avatar, gift,
    code, nickname, title, consent, confirmed } = body as Record<string, unknown>;
  // Reject extra fields too, including purported user IDs and actor overrides.
  const exact = (cmd: CircleCommand) => Object.keys(body).length === Object.keys(cmd).length ? cmd : null;
  const name = label(nickname, 24);
  if (action === "create") {
    const room = label(title, 48);
    return room && name && consent === true ? exact({ action, title: room, nickname: name, consent }) : null;
  }
  if (action === "preview" || action === "join") {
    if (typeof code !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(code)) return null;
    if (action === "preview") return exact({ action, code });
    return consent === true && name ? exact({ action, code, nickname: name, consent }) : null;
  }
  if (!circleId(roomId)) return null;
  switch (action) {
    case "invite": case "revoke":
      return exact({ action, roomId });
    case "close": case "leave":
      return confirmed === true ? exact({ action, roomId, confirmed }) : null;
    case "remove":
      return confirmed === true && circleId(memberId) ? exact({ action, roomId, memberId, confirmed }) : null;
    case "avatar":
      return avatar === null || avatar === "owl" || avatar === "fox" || avatar === "cat"
        ? exact({ action, roomId, avatar }) : null;
    case "visit":
      return circleId(memberId) ? exact({ action, roomId, memberId }) : null;
    case "start": {
      if (kind === "lesson") {
        return lesson === "prepare" || lesson === "retry" || lesson === "check"
          ? exact({ action, roomId, kind, lesson }) : null;
      }
      const task = label(title, 80);
      if (!task || typeof target !== "number" || !Number.isInteger(target) || target < 1 || target > 100) return null;
      if (kind === "goal") return exact({ action, roomId, kind, title: task, target });
      return kind === "pair" && circleId(memberId)
        ? exact({ action, roomId, kind, title: task, target, memberId }) : null;
    }
    case "step": case "accept":
      return circleId(activityId) ? exact({ action, roomId, activityId }) : null;
    case "discard":
      return confirmed === true && circleId(activityId) ? exact({ action, roomId, activityId, confirmed }) : null;
    case "gift":
      return circleId(memberId) && circleId(activityId) && (gift === "star" || gift === "leaf" || gift === "cup")
        ? exact({ action, roomId, memberId, activityId, gift }) : null;
    default: return null;
  }
}

export async function readCommand(request: Request): Promise<CircleCommand | null> {
  return circleCommand(await readCircleJson(request));
}

export async function readCircleJson(request: Request): Promise<unknown> {
  if (!request.body || request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let data = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(data + decoder.decode());
      size += value.length;
      if (size > 2048) {
        await reader.cancel();
        return null;
      }
      data += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}
