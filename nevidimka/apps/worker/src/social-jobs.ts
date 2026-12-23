import { claimSocialDeliveries, finishSocialDelivery, getUserById, readSocialMediaSettings,
  recoverStaleSocialDeliveries, signSocialMediaUrl } from "@nevidimka/db";
import { socialDestinations } from "@nevidimka/shared-types";
import { publishSocial, SocialPublishError, type SocialTransport } from "./social-publish.js";

export async function processSocialDeliveries(env: Record<string, string | undefined> = process.env, transport?: SocialTransport): Promise<void> {
  const owner = env.SOCIAL_OWNER_TELEGRAM_ID?.trim();
  const destinations = socialDestinations(env);
  const media = readSocialMediaSettings(env);
  if (!owner || !destinations.length) return;
  await recoverStaleSocialDeliveries();
  const jobs = await claimSocialDeliveries(destinations.map(({ platform }) => platform), 1);
  for (const job of jobs) {
    const destination = destinations.find(({ platform }) => platform === job.platform);
    const user = await getUserById(job.userId);
    if (!destination || user?.telegramId !== owner) {
      await finishSocialDelivery(job.userId, job.id, { status: "failed", error: "Площадка не настроена для этого пользователя." });
      continue;
    }

    if (job.sourceKind === "video" && !media) {
      await finishSocialDelivery(job.userId, job.id, { status: "failed", error: "Выдача видео для площадки не настроена." });
      continue;
    }

    let externalId: string;
    try {
      const videoUrl = job.sourceKind === "video" && media
        ? signSocialMediaUrl(media, { userId: job.userId, deliveryId: job.id }) : undefined;
      externalId = await publishSocial(destination, { text: job.text, videoUrl }, transport);
    } catch (error) {
      const knownFailure = error instanceof SocialPublishError && error.outcome === "failed";
      await finishSocialDelivery(job.userId, job.id, {
        status: knownFailure ? "failed" : "uncertain",
        error: knownFailure ? "Площадка отклонила публикацию." : "Проверьте публикацию на площадке.",
      });
      continue;
    }
    await finishSocialDelivery(job.userId, job.id, { status: "published", externalId });
  }
}
