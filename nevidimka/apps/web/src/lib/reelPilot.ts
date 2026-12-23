import { createHash } from "node:crypto";
import { stat, unlink } from "node:fs/promises";
import { join } from "node:path";

// This mode is configured only on a dedicated HTTPS instance, never via a request header.
export function isPilotRequest(req: Request) {
  const configured = process.env.REELS_PILOT_ORIGIN;
  if (!configured || process.env.NODE_ENV !== "production" || !process.env.OWNER_TELEGRAM_ID) return false;
  const host = req.headers.get("host");
  const origin = process.env.REELS_LOCAL_ONLY === "1" && host === "127.0.0.1:3460" ? "https://127.0.0.1:3460" : configured;
  return !!host && origin === "https://" + host &&
    (req.method === "GET" || req.headers.get("origin") === origin);
}

let attempts = 0;
let resetAt = 0;
export async function consumeReelCode(code: unknown) {
  const dir = process.env.REELS_PAIR_DIR;
  if (!dir || typeof code !== "string" || !/^[0-9]{12}$/.test(code)) return false;
  const now = Date.now();
  if (now >= resetAt) {
    attempts = 0;
    resetAt = now + 60000;
  }
  if (++attempts > 8) return false;
  const path = join(dir, "once-" + createHash("sha256").update(code).digest("hex"));
  try {
    const age = now - (await stat(path)).mtimeMs;
    if (age < 0 || age >= 600000) return false;
    await unlink(path); // Exactly one caller can consume this temporary challenge.
    return true;
  } catch {
    return false;
  }
}

