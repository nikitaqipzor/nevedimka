import {
  claimCapsuleNotice,
  finishCapsuleNotice,
  listCapsuleNotices,
  type CapsuleNoticeResult,
} from "@nevidimka/db";
import { createLogger } from "@nevidimka/logger";
import { GrammyError, InlineKeyboard, type Bot } from "grammy";
import type { BotContext } from "../types.js";

const log = createLogger("bot:jobs:capsules");
const queue = { list: listCapsuleNotices, claim: claimCapsuleNotice, finish: finishCapsuleNotice };

function keyboard(base?: string) {
  if (!base) return undefined;
  try {
    const url = new URL(base);
    if (url.protocol !== "https:" || url.username || url.password) return undefined;
    return new InlineKeyboard().webApp("Открыть капсулы", new URL("/capsules", url).href);
  } catch {
    return undefined;
  }
}

export async function runCapsuleJob(
  bot: Pick<Bot<BotContext>, "api">,
  notices = queue,
  base = process.env.APP_BASE_URL
): Promise<void> {
  for (const key of await notices.list()) {
    try {
      const claim = await notices.claim(key);
      if (!claim) continue;
      let result: CapsuleNoticeResult = "failed";
      let delay = 0;
      // A personal Telegram user ID only. Never deliver to a group, username or channel.
      if (/^[1-9]\d*$/.test(claim.telegramId) && Number.isSafeInteger(Number(claim.telegramId))) {
        try {
          await bot.api.sendMessage(
            claim.telegramId,
            "Я принёс тебе послание из прошлого. Загляни в «Капсулы» в приложении «Невидимка».",
            { protect_content: true, reply_markup: keyboard(base) }
          );
          result = "sent";
        } catch (err) {
          // HTTP failures/timeouts are ambiguous. Retry only an explicit API rejection.
          if (!(err instanceof GrammyError)) result = "uncertain";
          else if (err.error_code === 429 || err.error_code >= 500) {
            result = "retry";
            delay = err.parameters.retry_after ?? 0;
          }
        }
      }
      await notices.finish(key, claim.attempts, result, delay);
    } catch {
      // Never log an API payload, a chat ID, or the original exception.
      log.error("capsule notice processing failed");
    }
  }
}
