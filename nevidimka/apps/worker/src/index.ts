import "dotenv/config";
import { claimVideoAssetsForProcessing, dueStoryOwners, recoverStaleVideoJobs, scheduleNextStory } from "@nevidimka/db";
import { createLogger } from "@nevidimka/logger";
import { processConfirmedAsset, processUploadedAsset } from "./jobs.js";
import { processSocialDeliveries } from "./social-jobs.js";
import { processStudioDelivery } from "./studio-jobs.js";
import { processStoryExport } from "./story-jobs.js";

const log = createLogger("worker");

const POLL_INTERVAL_MS = Number(process.env.WORKER_POLL_INTERVAL_MS ?? 5000);
const STALE_JOB_MINUTES = Number(process.env.WORKER_STALE_JOB_MINUTES ?? 15);
/**
 * How many times a video job may be claimed before it is dead-lettered
 * (marked 'failed' and left alone). Bounds the requeue loop in
 * recoverStaleVideoJobs — see migration 011 for the failure this prevents.
 */
const MAX_JOB_ATTEMPTS = Number(process.env.WORKER_MAX_JOB_ATTEMPTS ?? 3);

async function tickVideo(): Promise<void> {
  try {
    const { requeued, deadLettered } = await recoverStaleVideoJobs(
      STALE_JOB_MINUTES,
      MAX_JOB_ATTEMPTS
    );
    if (requeued > 0) {
      log.warn(
        { requeued },
        "recovered job(s) stuck in processing/rendering (worker likely crashed or restarted mid-job) — requeued with backoff"
      );
    }
    if (deadLettered > 0) {
      // Deliberately louder than a requeue: this is a job giving up for
      // good, and the only signal that something is un-processable rather
      // than merely unlucky.
      log.error(
        { deadLettered, maxAttempts: MAX_JOB_ATTEMPTS },
        "job(s) exhausted their retry budget and were marked failed — needs a human look"
      );
    }

    // Claiming already moves these to 'processing'/'rendering', so the
    // handlers below receive assets that no other worker can pick up.
    const uploaded = await claimVideoAssetsForProcessing("uploaded");
    for (const asset of uploaded) {
      log.info({ assetId: asset.id, attempt: asset.attempts }, "processing upload -> preview");
      await processUploadedAsset(asset);
    }

    const confirmed = await claimVideoAssetsForProcessing("confirmed");
    for (const asset of confirmed) {
      log.info({ assetId: asset.id, attempt: asset.attempts }, "processing confirmed -> render+publish");
      await processConfirmedAsset(asset);
    }
  } catch (err) {
    log.error({ err }, "poll tick failed");
  }
}

async function tickSocial(): Promise<void> {
  try {
    await processSocialDeliveries();
  } catch {
    log.error("social publication tick failed");
  }
}

async function tickStudio(): Promise<void> {
  try {
    await processStudioDelivery();
  } catch {
    log.error("studio publication tick failed");
  }
}

async function tickStory(): Promise<void> {
  try {
    await processStoryExport();
  } catch {
    log.error("story export tick failed");
  }
}

async function tickStoryCalendar() {
  try {
    for (const owner of await dueStoryOwners()) {
      await scheduleNextStory(owner).catch(() => log.error("story schedule failed"));
    }
  } catch {
    log.error("story calendar unavailable");
  }
}

async function poll(tick: () => Promise<void>, interval = POLL_INTERVAL_MS): Promise<never> {
  // Each queue waits for its own job to finish before claiming more work.
  for (;;) {
    await tick();
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}

log.info({ pollIntervalMs: POLL_INTERVAL_MS }, "worker started");
Promise.all([poll(tickVideo), poll(tickSocial), poll(tickStudio), poll(tickStory), poll(tickStoryCalendar, 60_000)]).catch((err) => {
  log.fatal({ err }, "fatal error in worker");
  process.exit(1);
});
