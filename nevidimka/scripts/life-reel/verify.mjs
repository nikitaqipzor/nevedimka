// Requires an isolated local development instance with a test user.
import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import { chromium } from "playwright";

const port = Number(process.argv[2] || 3000);
assert.ok(Number.isInteger(port) && port > 0 && port < 65536);
const base = "http://127.0.0.1:" + port;
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  const attempts = [];
  await page.route("**/*", (request) => {
    const req = request.request();
    const { origin, pathname } = new URL(req.url());
    if (origin !== base) return request.abort();
    if (req.method() === "POST" && !["/api/auth/miniapp", "/api/studio/reel"].includes(pathname)) {
      attempts.push(pathname);
      return request.abort();
    }
    return request.continue();
  });
  await page.goto(base + "/studio", { waitUntil: "networkidle" });
  await page.getByText("Создать Reels из моей жизни").click();
  await page.waitForURL(base + "/studio/reel");
  await page.locator("fieldset:enabled").waitFor();
  if (!(await page.getByText("Попробовать на примере").isVisible())) {
    throw Error("Use an isolated empty test account for this check");
  }
  await page.getByText("Попробовать на примере").click();
  const response = page.waitForResponse(
    (r) =>
      r.url() === base + "/api/studio/reel" &&
      r.request().method() === "POST" &&
      r.request().postDataBuffer()?.includes(Buffer.from("render")) === true,
    { timeout: 180000 },
  );
  await page.getByRole("button", { name: "Смонтировать Reels" }).click();
  const exportResult = await response;
  assert.equal(exportResult.status(), 200);
  const job = await exportResult.json();
  assert.ok(["queued", "speech", "editing", "checking", "ready"].includes(job.status));
  await page.reload({ waitUntil: "networkidle" });
  await page.locator("video[controls]").waitFor({ timeout: 180000 });
  const download = page.waitForEvent("download");
  await page.getByText("Скачать MP4").click();
  const size = (await stat(await (await download).path())).size;
  assert.ok(size > 0 && size <= 20 * 1024 * 1024);
  const duration = await page.locator("video[controls]").evaluate(async (v) => {
    await v.play();
    await new Promise((r) => setTimeout(r, 1200));
    v.pause();
    return v.duration;
  });
  console.log("revision", job.revision);
  assert.ok(duration > 35 && duration < 65);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.getByRole("button", { name: "Передать черновик в студию" }).click();
  await page.waitForURL(base + "/studio");
  await page.waitForFunction(() => Number.isFinite(document.querySelector("video")?.duration));
  assert.equal(await page.locator("video").evaluate((v) => v.duration), duration);
  assert.ok(await page.getByRole("button", { name: "Опубликовать" }).isDisabled());
  assert.deepEqual(attempts, []);
  console.log({ duration, size, publicationAttempts: attempts.length });
} finally {
  await browser.close();
}
