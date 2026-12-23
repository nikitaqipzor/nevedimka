import { statfs } from "node:fs/promises";
import { tmpdir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
import { closePool, withSystemContext } from "@nevidimka/db";
import { processReel, reelChecks, removeStaleJobs } from "./reel-jobs.js";
if (
  process.env.NODE_ENV === "production" ||
  !["localhost", "127.0.0.1"].includes(new URL(process.env.DATABASE_URL || "").hostname)
)
  throw Error("Local Reels database required");
let drain = false;
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    drain = true;
  });
const capabilities = await reelChecks();
console.log(JSON.stringify({ event: "started", ...capabilities }));
async function loop() {
  while (!drain) {
    try {
      if (!(await processReel())) await wait(850);
    } catch {
      console.warn("Reels worker unavailable");
      await wait(3000);
    }
  }
}
const monitor = setInterval(async () => {
  try {
    await removeStaleJobs();
    const stats = await withSystemContext((c) =>
      c.query(
        "select count(*) pending,round(extract(epoch from now()-min(queued_at))) oldest from reel_versions where status='queued'",
      ),
    );
    const disk = await statfs(tmpdir());
    console.log(JSON.stringify({ event: "queue", ...stats.rows[0], freeBytes: disk.bavail * disk.bsize }));
  } catch {
    console.warn("Queue metrics unavailable");
  }
}, 60000);
await Promise.all([loop(), loop()]);
clearInterval(monitor);
await closePool();
