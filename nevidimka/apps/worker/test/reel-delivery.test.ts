import test from "node:test";
import assert from "node:assert/strict";
import { publishSocial, SocialPublishError } from "../src/social-publish.js";
import { storageAvailable } from "../src/reel-jobs.js";

const target = { platform: "instagram" as const, token: "test", accountId: "123", apiVersion: "v25.0" };
const post = { text: "Test", videoUrl: "https://media.example/reel.mp4" };
for (const status of [401, 429, 408]) {
  test("Instagram final response " + status + " never retries automatically", async () => {
    let count = 0;
    const request: typeof fetch = async () => {
      count++;
      if (count === 1) return Response.json({ id: "container" });
      if (count === 2) return Response.json({ status_code: "FINISHED" });
      return Response.json({ error: "test" }, { status });
    };
    await assert.rejects(
      publishSocial(target, post, { request, wait: async () => {} }),
      (e) => e instanceof SocialPublishError && e.outcome === (status === 408 ? "uncertain" : "failed"),
    );
    assert.equal(count, 3);
  });
}
test("the worker reserves workspace before copying any files", () => {
  assert.equal(storageAvailable(0), false);
  assert.equal(storageAvailable(1024 ** 3), false);
  assert.equal(storageAvailable(2 * 1024 ** 3), true);
});
