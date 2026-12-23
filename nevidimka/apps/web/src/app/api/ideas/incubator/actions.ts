import { AiRateLimitExceededError } from "@nevidimka/ai";
import { validateTextLength } from "@nevidimka/shared-types";
import { todayInTimezone } from "../../../../lib/dates";

type Services = Pick<typeof import("@nevidimka/db"),
  "saveIncubatorIdea" | "claimIncubatorReview" | "finishIncubatorReview" |
  "planIncubatorTasks" | "getUserById"
> & Pick<typeof import("@nevidimka/ai"), "analyzeIncubatorIdea">;

const uuid = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

function error(status: number, code: string, message: string) {
  return { status, body: { code, message } };
}

const invalid = error(400, "BAD_REQUEST", "Проверь текст идеи или выбранные шаги.");
const unavailable = error(404, "NOT_FOUND", "Идея недоступна для разбора. Обнови список идей.");
const busy = error(409, "BUSY", "Разбор уже начат. Открой идею ещё раз через минуту.");
export const storageFailure = error(503, "STORAGE", "Не удалось получить ответ. Повтори запрос.");

export async function incubatorAction(userId: string, raw: unknown, services: Services) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return invalid;
  const body = raw as Record<string, unknown>;
  const { action, ideaId, reviewId, indexes } = body;
  const fields = Object.keys(body).length;

  if (action === "save" && fields === 2 && typeof body.text === "string") {
    const text = body.text.trim();
    if (!text || text.includes("\0")) return invalid;
    const reason = validateTextLength("ideaText", text);
    if (reason) return error(400, "TEXT_TOO_LONG", reason);
    return { status: 200, body: await services.saveIncubatorIdea(userId, text) };
  }

  if (!uuid(ideaId)) return invalid;
  if (action === "analyze" && fields === 2) {
    const claim = await services.claimIncubatorReview(userId, ideaId);
    if (claim.state === "ready") return { status: 200, body: { review: claim.review } };
    if (claim.state !== "claimed") return claim.state === "busy" ? busy : unavailable;

    const release = () => services.finishIncubatorReview(userId, ideaId, claim.reviewId, null);
    const reason = validateTextLength("ideaText", claim.text);
    if (reason || !claim.text.trim()) {
      await release();
      return reason ? error(400, "TEXT_TOO_LONG", reason) : invalid;
    }
    let analysis;
    try {
      analysis = await services.analyzeIncubatorIdea(userId, claim.text);
    } catch (err) {
      await release();
      if (err instanceof AiRateLimitExceededError) return error(429, "RATE_LIMIT", err.message);
      return error(503, "AI_UNAVAILABLE", "Идея сохранена. Сейчас AI не смог её разобрать. Попробуй ещё раз позже.");
    }
    const review = await services.finishIncubatorReview(userId, ideaId, claim.reviewId, analysis);
    return review ? { status: 200, body: { review } } : busy;
  }

  if (action === "plan" && fields === 4 && uuid(reviewId) && Array.isArray(indexes) &&
      indexes.length >= 1 && indexes.length <= 3 && indexes.every(i => Number.isInteger(i) && i >= 0 && i < 3) &&
      new Set(indexes).size === indexes.length) {
    const user = await services.getUserById(userId);
    if (!user) return unavailable;
    const result = await services.planIncubatorTasks(
      userId, ideaId, reviewId, indexes, todayInTimezone(user.timezone)
    );
    if (result.state === "unavailable") return unavailable;
    if (result.state === "plan_required") {
      return error(409, "PLAN_REQUIRED", "Сначала создай план и главную задачу в разделе «Сегодня». Разбор сохранён.");
    }
    if (result.state !== "ready") return invalid;
    return { status: 200, body: { added: result.added, planned: result.planned } };
  }

  return invalid;
}
