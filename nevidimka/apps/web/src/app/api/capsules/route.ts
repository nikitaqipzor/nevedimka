import { countReadyCapsules, listCapsules, sealCapsule } from "@nevidimka/db";
import { json, unavailable, withOwner } from "./responses";
import { readCapsule } from "./upload";

export function GET(request: Request) {
  return withOwner(async userId => {
    if (new URL(request.url).searchParams.get("reminder") === "1") {
      return json({ ready: await countReadyCapsules(userId) });
    }
    const inbox = await listCapsules(userId);
    return inbox.choices.length ? json(inbox) : unavailable();
  });
}

export function POST(request: Request) {
  return withOwner(async userId => {
    const input = await readCapsule(request);
    if ("message" in input) return json({ message: input.message }, input.status);
    const result = await sealCapsule(userId, input);
    return result ? json(result, result.repeated ? 200 : 201) : unavailable();
  });
}
