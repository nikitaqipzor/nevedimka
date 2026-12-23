import { listProfileMapChanges } from "@nevidimka/db";
import { invalid, json, withProfileSession } from "../common";

export function GET(request: Request) {
  return withProfileSession(async (userId) => {
    const before = new URL(request.url).searchParams.get("before");
    if (before !== null && (!/^[1-9]\d{0,18}$/.test(before) || BigInt(before) > 9223372036854775807n)) {
      return invalid();
    }
    return json(await listProfileMapChanges(userId, before));
  });
}
