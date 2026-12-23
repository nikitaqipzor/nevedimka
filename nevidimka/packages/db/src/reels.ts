import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { withSystemContext, withUserContext } from "./client.js";

export interface ReelSource {
  id: string;
  text: string;
  source: string;
  shot?: number;
}
export interface ReelPlan {
  schema: 1;
  facts: ReelSource[];
  title: string;
  notes: string;
  caption: string;
  demo: boolean;
  labels: string[];
  assets: string[];
  voice: string | null;
  music: string | null;
  speaker: string;
  scenes: {
    text: string;
    shot: number;
    source?: string;
    start?: number;
    end?: number;
    focus?: number;
    manual?: boolean;
  }[];
  delay: number;
  height: 1280 | 1920;
}
export type ReelFile = { mime: string; bytes: Buffer };
export type ReelVersion = {
  id: string;
  revision: number;
  plan: ReelPlan;
  status: string;
  reason: string | null;
  attempts: number;
};
export type ReelClaim = { id: string; userId: string; attempts: number };
const fields = "id, revision, plan, status, reason, attempts";
export const reelDigest = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
const active = "('speech','editing','checking')";

async function checkSources(c: PoolClient, owner: string, plan: ReelPlan) {
  if (!plan.facts.length) return;
  const refs = await c.query<{ id: string; source: string }>(
    `
    select id,'entry' as source from story_entries where user_id=$1 and id=any($2)
    union all select id,'report' from evidences where user_id=$1 and id=any($2)
    union all select id,'task' from tasks where user_id=$1 and id=any($2) and status<>'cancelled'
    union all select id,'plan' from daily_plans where user_id=$1 and id=any($2)`,
    [owner, plan.facts.map((f) => f.id)],
  );
  const missing = plan.facts.filter((f) => !refs.rows.some((r) => r.id === f.id && r.source === f.source));
  if (missing.length) {
    const scenes = plan.scenes.flatMap((s, i) =>
      missing.some((f) => f.shot === s.shot || f.id === s.source) ? [i + 1] : [],
    );
    throw new Error("revoked:" + scenes.join(","));
  }
}

export async function saveReel(
  owner: string,
  plan: ReelPlan,
  files: Map<string, ReelFile>,
  base: string | null,
  enqueue: boolean,
) {
  return withUserContext(owner, async (c) => {
    await c.query("select pg_advisory_xact_lock(hashtext($1))", ["reels:" + owner]);
    await checkSources(c, owner, plan);
    const fingerprint = reelDigest(JSON.stringify(plan));
    const latest = (
      await c.query<ReelVersion & { fingerprint: string }>(
        "select " + fields + ", fingerprint from reel_versions where user_id=$1 order by revision desc limit 1",
        [owner],
      )
    ).rows[0];
    if (latest?.fingerprint !== fingerprint && (latest?.id ?? null) !== base) throw Error("conflict");
    let row: ReelVersion = latest;
    if (!latest || latest.fingerprint !== fingerprint) {
      const keys = [...plan.assets, plan.voice, plan.music].filter((v): v is string => !!v && v !== "auto");
      for (const [key, file] of files) {
        if (!keys.includes(key) || reelDigest(file.bytes) !== key) throw Error("media");
        await c.query(
          "insert into reel_assets(user_id,digest,mime,bytes) values($1,$2,$3,$4) on conflict do nothing",
          [owner, key, file.mime, file.bytes],
        );
      }
      const assets = await c.query<{ digest: string; size: number; mime: string }>(
        "select digest,octet_length(bytes) size,mime from reel_assets where user_id=$1 and digest=any($2)",
        [owner, keys],
      );
      let size = 0;
      for (const [i, key] of keys.entries()) {
        const file = assets.rows.find((f) => f.digest === key);
        if (!file || (i < plan.assets.length ? !/^(image|video)\//.test(file.mime) : !file.mime.startsWith("audio/")))
          throw Error("media");
        size += file.size;
      }
      if (size > 150 * 1024 * 1024) throw Error("quota");
      const used = await c.query(
        `select (select coalesce(sum(octet_length(bytes)),0) from reel_assets where user_id=$1)
       +(select coalesce(sum(coalesce(octet_length(output),0)+pg_column_size(plan)),0) from reel_versions where user_id=$1) as bytes`,
        [owner],
      );
      if (Number(used.rows[0].bytes) > 2 * 1024 ** 3 - 20971520) throw Error("quota");
      row = (
        await c.query<ReelVersion>(
          "insert into reel_versions(user_id,revision,fingerprint,plan) values ($1,$2,$3,$4) returning " + fields,
          [owner, (latest?.revision ?? 0) + 1, fingerprint, plan],
        )
      ).rows[0];
    }
    if (enqueue && ["draft", "failed", "cancelled"].includes(row.status)) {
      const queued = await c.query<ReelVersion>(
        `update reel_versions set status='queued',reason=null,queued_at=now(),updated_at=now()
       where user_id=$1 and id=$2 and status in ('draft','failed','cancelled') and attempts<3 returning ` + fields,
        [owner, row.id],
      );
      if (!queued.rows[0]) throw Error("attempts");
      return queued.rows[0];
    }
    return row;
  });
}

export async function readReel(owner: string, id?: string) {
  return withUserContext(owner, async (c) => {
    const row = (
      await c.query<ReelVersion>(
        "select " +
          fields +
          " from reel_versions where user_id=$1 and ($2::uuid is null or id=$2) order by revision desc limit 1",
        [owner, id ?? null],
      )
    ).rows[0];
    if (row) await checkSources(c, owner, row.plan);
    return row;
  });
}
export async function listReels(owner: string) {
  return withUserContext(
    owner,
    async (c) =>
      (
        await c.query(
          "select id,revision,status from reel_versions where user_id=$1 and status<>'draft' order by revision desc limit 20",
          [owner],
        )
      ).rows,
  );
}
export async function reelMedia(owner: string, id: string, key: string): Promise<ReelFile | undefined> {
  return withUserContext(owner, async (c) => {
    const row = (
      await c.query<ReelVersion>("select " + fields + " from reel_versions where user_id=$1 and id=$2", [owner, id])
    ).rows[0];
    if (!row) return;
    await checkSources(c, owner, row.plan);
    if (key === "output")
      return (
        await c.query(
          "select 'video/mp4' as mime,output as bytes from reel_versions where user_id=$1 and id=$2 and status='ready'",
          [owner, id],
        )
      ).rows[0];
    if (![...row.plan.assets, row.plan.voice, row.plan.music].includes(key)) return;
    return (await c.query("select mime,bytes from reel_assets where user_id=$1 and digest=$2", [owner, key])).rows[0];
  });
}
export async function cancelReel(owner: string, id: string) {
  return withUserContext(
    owner,
    async (c) =>
      (
        await c.query(
          `update reel_versions set status='cancelled',updated_at=now()
   where user_id=$1 and id=$2 and (status='queued' or status in ${active})`,
          [owner, id],
        )
      ).rowCount === 1,
  );
}
// System scope returns only a lease, never the diary, source bytes or the MP4.
export async function claimReel(): Promise<ReelClaim | undefined> {
  return withSystemContext(async (c) => {
    await c.query(`update reel_versions set status='failed',reason='stale',updated_at=now()
      where status in ${active} and attempts>=3 and updated_at<now()-interval '90 seconds'`);
    return (
      await c.query(`with next as (select id from reel_versions
     where attempts<3 and (status='queued' or (status in ${active} and updated_at<now()-interval '90 seconds'))
     order by queued_at,id limit 1 for update skip locked)
     update reel_versions v set status='speech',updated_at=now(),attempts=attempts+1
     from next where v.id=next.id returning v.id,v.attempts,v.user_id as "userId"`)
    ).rows[0];
  });
}

export async function markReel(
  job: ReelClaim,
  status: "speech" | "editing" | "checking" | "failed" | "ready",
  reason?: string,
  output?: Buffer,
) {
  return withUserContext(job.userId, async (c) => {
    if (status !== "failed") {
      const plan = (await c.query("select plan from reel_versions where user_id=$1 and id=$2", [job.userId, job.id]))
        .rows[0]?.plan;
      if (!plan) return false;
      await checkSources(c, job.userId, plan);
    }
    return (
      (
        await c.query(
          `update reel_versions set status=$4, reason=$5,output=$6,updated_at=now()
     where user_id=$1 and id=$2 and attempts=$3 and status in ${active}`,
          [job.userId, job.id, job.attempts, status, reason ?? null, output ?? null],
        )
      ).rowCount === 1
    );
  });
}
