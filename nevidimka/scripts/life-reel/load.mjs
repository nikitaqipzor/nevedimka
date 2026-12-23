// Run only against an isolated database with the standalone reel runner.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import * as db from "../../packages/db/dist/index.js";
const url = new URL(process.env.DATABASE_URL);
if (url.hostname !== "127.0.0.1" || url.username !== "reeltest" || process.argv[2] !== "--local-test")
  throw Error("isolated test only");
const root = process.argv[3];
await mkdir(join(root, "release"), { recursive: true });
const test = randomUUID().slice(0, 8);
const users = await Promise.all(
  Array.from({ length: 5 }, (_, i) => db.getOrCreateUser({ telegramId: "reel-" + test + "-" + i })),
);
// The benchmark accepts a captured render fixture or the bundled demo.
const fixture = await readFile(join(root, "render", "plan.json"), "utf8").catch(() => null);
const base = fixture ? JSON.parse(fixture) : { scenes: (await import("../../apps/web/src/lib/reelPlan.ts")).example };
const { default: sharp } = await import("sharp");
const sample = join(import.meta.dirname, "../../apps/web/public/reel-180.png");
const files = new Map();
const assets = [];
for (let i = 0; i < 8; i++) {
  const bytes = fixture
    ? await readFile(join(root, "render", String(i)))
    : await sharp(sample)
        .extract({
          left: Math.floor((i % 4) * 313.5) + 3,
          top: Math.floor(i / 4) * 627 + 3,
          width: 306,
          height: 620,
        })
        .jpeg({ quality: 95 })
        .toBuffer();
  const key = db.reelDigest(bytes);
  files.set(key, { bytes, mime: "image/jpeg" });
  assets.push(key);
}
const rows = [];
const heads = users.map(() => null);
const start = Date.now();
for (let batch = 0; batch < 20; batch++) {
  const long = batch % 5 === 0;
  const began = Date.now();
  const jobs = await Promise.all(
    users.map((u, i) => {
      const scenes = long ? base.scenes.slice(0, -1) : base.scenes.slice(0, 1 + (batch % 2));
      const plan = {
        schema: 1,
        facts: [],
        title: "",
        notes: "",
        demo: true,
        caption: "",
        labels: assets.map(() => "test"),
        assets,
        voice: null,
        music: batch % 3 === 2 ? null : "auto",
        speaker: "Pavel",
        scenes: scenes.map((s, j) => ({ ...s, focus: (i + 1) / 6, shot: (s.shot + batch + i) % 8 })),
        delay: batch * 3,
        height: 1280,
      };
      return db.saveReel(u.id, plan, batch === 0 ? files : new Map(), heads[i], true);
    }),
  );
  let pending = new Set([0, 1, 2, 3, 4]);
  while (pending.size) {
    await wait(500);
    for (const i of pending) {
      const j = await db.readReel(users[i].id, jobs[i].id);
      if (["ready", "failed", "cancelled"].includes(j.status)) {
        heads[i] = j.id;
        rows.push({
          batch,
          i,
          long,
          seconds: (Date.now() - began) / 1000,
          status: j.status,
          reason: j.reason,
          attempts: j.attempts,
        });
        pending.delete(i);
      }
    }
    if (Date.now() - began > 600000) throw Error("timeout");
  }
  await writeFile(join(root, "release", "load.json"), JSON.stringify(rows));
  console.log(
    JSON.stringify({
      count: rows.length,
      ready: rows.filter((r) => r.status === "ready").length,
      elapsed: (Date.now() - start) / 1000,
    }),
  );
}
await db.closePool();
