import { claimStudioDelivery, finishStudioDelivery, getUserById, readSocialMediaSettings, signSocialMediaUrl } from "@nevidimka/db";
import { socialDestinations } from "@nevidimka/shared-types";
import { sendStudioMedia, TelegramApiError, verifyChannelAccess } from "@nevidimka/telegram";
import { publishSocial, SocialPublishError, type SocialTransport } from "./social-publish.js";

export async function processStudioDelivery(
  env: Record<string, string | undefined> = process.env, transport?: SocialTransport,
): Promise<void> {
  const job = await claimStudioDelivery();
  if (!job) return;
  const { userId, id, platform, caption, mime, channelId } = job;
  let sending = false;
  let externalId: string;
  try {
    const user = await getUserById(userId);
    if (!user || !job.bytes.length) throw new Error("Missing user or media");
    if (platform === "telegram") {
      const botToken = env.TELEGRAM_BOT_TOKEN?.trim();
      if (!botToken || !channelId || channelId !== user.channelId ||
          !["image/jpeg", "image/png", "video/mp4"].includes(mime) ||
          !(await verifyChannelAccess(channelId, user.telegramId, env))) {
        throw new Error("Invalid Telegram destination or media");
      }
      sending = true;
      const result = await sendStudioMedia(
        { botToken, apiBaseUrl: env.TELEGRAM_API_BASE_URL }, channelId, job.bytes, mime, caption,
      );
      externalId = String(result.messageId);
    } else {
      const owner = env.SOCIAL_OWNER_TELEGRAM_ID?.trim();
      const destination = socialDestinations(env).find(d => d.platform === platform);
      const settings = readSocialMediaSettings(env);
      if (!owner || owner !== user.telegramId || !destination || !settings ||
          (platform !== "instagram" && platform !== "threads") ||
          (mime !== "image/jpeg" && mime !== "video/mp4")) throw new Error("Invalid Meta destination or media");
      const url = signSocialMediaUrl(settings, { userId, deliveryId: id });
      sending = true;
      externalId = await publishSocial(destination, mime === "video/mp4"
        ? { text: caption, videoUrl: url } : { text: caption, image: { url } }, transport);
    }
  } catch (error) {
    const rejected = (error instanceof SocialPublishError && error.outcome === "failed") ||
      (error instanceof TelegramApiError && error.errorCode !== undefined && error.errorCode >= 400 && error.errorCode < 500);
    await finishStudioDelivery(userId, id, sending && !rejected ? "uncertain" : "failed", null);
    return;
  }
  // Never submit again if persisting the provider's receipt fails.
  await finishStudioDelivery(userId, id, "published", externalId);
}
