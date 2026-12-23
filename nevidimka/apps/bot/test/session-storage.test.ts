import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { FileSessionStorage } from "../src/session.js";

test("a new storage instance restores a pending onboarding step for its own chat", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nevidimka-session-test-"));
  try {
    const first = new FileSessionStorage(directory);
    await first.write("10", {
      awaiting: { kind: "onboarding_goal" },
      onboardingDraft: { commitmentText: "Тестовое обещание" },
    });

    const restarted = new FileSessionStorage(directory);
    assert.deepEqual(await restarted.read("10"), {
      awaiting: { kind: "onboarding_goal" },
      onboardingDraft: { commitmentText: "Тестовое обещание" },
    });
    assert.equal(await restarted.read("11"), undefined);
    await restarted.delete("10");
    assert.equal(await first.read("10"), undefined);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
