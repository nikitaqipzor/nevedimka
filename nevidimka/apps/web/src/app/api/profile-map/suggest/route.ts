import { AiRateLimitExceededError, profileMapAiConfigured, suggestProfileMap } from "@nevidimka/ai";
import { selectProfileMapFacts } from "@nevidimka/db";
import { invalid, json, readBody, readSources, stale, withProfileSession } from "../common";

const unavailable = () => json({
  code: "AI_UNAVAILABLE", message: "AI сейчас недоступен. Можно добавить наблюдение самостоятельно.",
}, 503);

export function POST(request: Request) {
  return withProfileSession(async (userId) => {
    const body = await readBody(request, ["sources"]);
    const refs = readSources(body?.sources);
    if (!refs) return invalid();
    if (!profileMapAiConfigured()) return unavailable();
    const facts = await selectProfileMapFacts(userId, refs);
    if (!facts) return stale();
    // The DB transaction has finished. Never hold a lock during an AI call.
    try {
      return json({ suggestion: await suggestProfileMap(userId, facts) });
    } catch (error) {
      if (error instanceof AiRateLimitExceededError) {
        return json({ code: "AI_RATE_LIMIT_EXCEEDED", message: error.message }, 429);
      }
      return unavailable();
    }
  });
}
