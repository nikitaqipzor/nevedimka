import type { ReportCommand } from "@nevidimka/db";
import { circleId } from "../command";
import { validDay, type Span } from "../../../circles/period";

export type Analyze = { action: "analyze"; roomId: string; day: string; period: Span; consent: true };
export function reportText(value: unknown, max: number) {
  return typeof value === "string" && value.trim().length <= max && !/[\0-\x08\x0b\x0c\x0e-\x1f\p{Cs}\u202a-\u202e]/u.test(value)
    ? value.trim() : null;
}
export function command(value: unknown): ReportCommand | Analyze | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { action, roomId, reportId, commentId, confirmed, kind, day, period, consent, message } = value as Record<string,unknown>;
  if (!circleId(roomId)) return null;
  const size = Object.keys(value).length;
  if (action === "analyze") {
    return size === 5 && validDay(day) && (period === "week" || period === "month") && consent === true
      ? { action, roomId, day, period, consent } : null;
  }
  if (!circleId(reportId)) return null;
  if (action === "removeComment" && size === 5 && confirmed === true && circleId(commentId)) {
    return { action, roomId, reportId, commentId, confirmed };
  }
  if (size !== 4) return null;
  if (action === "withdraw" && confirmed === true) return { action, roomId, reportId, confirmed };
  if (action === "react" && (kind === null || kind === "support" || kind === "clap" || kind === "fire")) {
    return { action, roomId, reportId, kind };
  }
  const text = reportText(message,500);
  return action === "comment" && text ? { action, roomId, reportId, message: text } : null;
}

export function publication(form: FormData) {
  const roomId = form.get("roomId");
  const day = form.get("day");
  const result = reportText(form.get("result"),1000);
  const note = reportText(form.get("note") ?? "",500);
  const file = form.get("file");
  const audience = form.get("audience");
  if (typeof audience !== "string") return null;
  const ids = audience.split(",");
  if (ids.length > 8 || !ids.every(circleId) || new Set(ids).size !== ids.length) return null;
  for (const key of form.keys()) {
    if (!["roomId","day","result","note","file","consent","audience"].includes(key) || form.getAll(key).length !== 1) return null;
  }
  if (!circleId(roomId) || !validDay(day) || !result || note === null || form.get("consent") !== "true"
      || file !== null && !(file instanceof File)) return null;
  return { roomId,day,result,note,file,audience:ids };
}
