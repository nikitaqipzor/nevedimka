import { withSystemContext, withUserContext } from "./client.js";
import type { PoolClient } from "pg";
import { makeStoryFilm } from "./story-book.js";
import { storyProgram, storyEpisode, type StoryProgram } from "./story-series.js";
export { storyProgram, storyEpisode, type StoryProgram, type StoryReel } from "./story-series.js";

export interface StoryMedia {
  mime: string;
  bytes: Buffer;
}
export interface StoryEntryInput {
  day: string;
  missionId: string | null;
  text: string;
  media: StoryMedia | null;
}
export interface StoryItem {
  id: string;
  day: string;
  source: "entry" | "report" | "task" | "plan";
  text: string;
  missionId: string | null;
  mime: string | null;
  status: string | null;
}
export interface StoryMission {
  id: string;
  title: string;
  status: string;
  milestones: string[];
}
export interface StorySources {
  items: StoryItem[];
  missions: StoryMission[];
}

export async function createStoryEntry(userId: string, input: StoryEntryInput): Promise<string | null> {
  return withUserContext(userId, async client => {
    const result = await client.query<{ id: string }>(
      `insert into story_entries(user_id, day, mission_id, note, mime, bytes)
       select $1,$2,$3,$4,$5,$6
       where $3::uuid is null or exists(select 1 from missions where user_id=$1 and id=$3)
       returning id`,
      [userId, input.day, input.missionId, input.text, input.media?.mime, input.media?.bytes]
    );
    return result.rows[0]?.id ?? null;
  });
}

// Calendar days of plans/entries are already local. Convert timestamps once,
// in the user's zone. Never send storage paths or binary assets in the timeline.
export async function getStorySources(userId: string, end: string, timezone: string): Promise<StorySources> {
  return withUserContext(userId, client => readSources(client, userId, end, timezone));
}

async function readSources(client: PoolClient, userId: string, end: string, timezone: string) {
    const missions = await client.query<StoryMission>(
      `select m.id, m.title, m.status, array(
          select s.title from milestones s where s.mission_id=m.id and s.status='done' order by s.target_day
        ) as milestones
       from missions m where m.user_id=$1 order by (m.status='active') desc, m.created_at desc`,
      [userId]
    );
    const items = await client.query<StoryItem>(
      `select id, day, source, text, mission_id as "missionId", mime, status from (
        select id, day, 'entry' as source, note as text, mission_id, mime, null::text as status, created_at
          from story_entries where user_id=$1
        union all
        select e.id, (e.created_at at time zone $3)::date, 'report',
          coalesce(nullif(e.raw_text,''), e.transcript, ''), t.mission_id,
          case when e.storage_path is not null then
            case e.kind when 'voice' then 'audio/ogg' when 'video' then 'video/mp4' end end,
          null, e.created_at
          from evidences e left join tasks t on t.id=e.task_id and t.user_id=e.user_id
          where e.user_id=$1
        union all
        select t.id, coalesce(p.date,(t.created_at at time zone $3)::date), 'task', t.title,
          t.mission_id, null, t.status, t.created_at
          from tasks t left join daily_plans p on p.id=t.daily_plan_id and p.user_id=t.user_id
          where t.user_id=$1 and t.status <> 'cancelled'
        union all
        select id, date, 'plan', concat_ws(E'\\n', nullif(check_in_note,''), nullif(evening_review_note,''),
            case when energy is not null then 'Энергия ' || energy || '/5' end,
            case when mood is not null then 'Настроение ' || mood || '/5' end),
          null, null, null, created_at
          from daily_plans where user_id=$1 and (nullif(check_in_note,'') is not null
            or nullif(evening_review_note,'') is not null or energy is not null or mood is not null)
      ) history where day between $2::date - 179 and $2::date order by day, created_at, id`,
      [userId, end, timezone]
    );
    return { items: items.rows, missions: missions.rows };
}

export type StoryFilm = "month" | "documentary";
export type StoryVoice = "Irina" | "Pavel" | "none";
export interface StoryEdit {
  index: number;
  text: string;
  start: number;
}
export interface StoryCut {
  voice: StoryVoice;
  music: boolean;
  edits: StoryEdit[];
}
export interface StoryScene {
  program?: StoryProgram;
  direction?: string;
  illustrated?: boolean;
  pause?: {pos:number; seconds:number};
  label: string;
  text: string;
  detail: string;
  dayNo?: number;
  start?: number;
  // Only the opening card carries the immutable edit decision list.
  cut?: StoryCut;
  media?: { id: string; source: "entry" | "report"; mime: string };
}
export interface StoryExport {
  direction?: string;
  title?: string;
  id: string;
  kind: StoryFilm;
  end: string;
  fingerprint: string;
  status: "queued" | "rendering" | "ready" | "failed";
  skipped: number;
  cut?: StoryCut;
  warnings?: string[];
}
const exportFields = `id, kind, end_day as "end", fingerprint, status, skipped,
  scenes->0->>'direction' as direction, scenes->0->>'text' as title,
  scenes->0->'cut' as cut, scenes->0->'warnings' as warnings`;

export async function listStoryExports(userId: string, end: string): Promise<StoryExport[]> {
  return withUserContext(userId, async client => (await client.query<StoryExport>(
    `select ${exportFields} from story_exports
     where user_id=$1 and (end_day=$2 or status in ('queued','rendering'))
     order by updated_at desc limit 24`, [userId, end]
  )).rows);
}

export async function queueStoryExport(
  userId: string, kind: StoryFilm, end: string, fingerprint: string, scenes: StoryScene[]
): Promise<StoryExport | null> {
  return withUserContext(userId, client => enqueue(client, userId, kind, end, fingerprint, scenes));
}

async function enqueue(
  client: PoolClient, userId: string, kind: StoryFilm, end: string, fingerprint: string, scenes: StoryScene[]
) {
    // Serialize retries and double taps for this user, including on different films.
    await client.query("select pg_advisory_xact_lock(hashtextextended($1, 14))", [userId]);
    const existing = (await client.query<StoryExport>(
      `select ${exportFields} from story_exports
       where user_id=$1 and (fingerprint=$2 or status in ('queued','rendering'))`, [userId, fingerprint]
    )).rows;
    const same = existing.find(job => job.fingerprint === fingerprint);
    if (same && same.status !== "failed") {
      // A scheduled series must retry after an already running single cut
      // instead of silently losing the remaining topics.
      if (same.status !== "ready" && (scenes[0].program?.tracks.length ?? 0)>1) return null;
      return same;
    }
    if (existing.some(job => job.status === "queued" || job.status === "rendering")) return null;
    const result = await client.query<StoryExport>(
      `insert into story_exports (user_id,kind,end_day,fingerprint,scenes) values ($1,$2,$3,$4,$5)
       on conflict (user_id,fingerprint) do update
       set status='queued', scenes=excluded.scenes, attempts=0, updated_at=now()
       where story_exports.user_id=$1 and story_exports.status='failed'
       returning ${exportFields}`,
      [userId, kind, end, fingerprint, JSON.stringify(scenes)]
    );
    return result.rows[0] ?? null;
}

// Continue inside the same owner transaction. Only one row can be active.
async function queueNext(client: PoolClient, userId: string, program: StoryProgram) {
  let last: StoryExport | null = null;
  for (let n=0; n<program.tracks.length; n++) {
    const {fingerprint,scenes} = storyEpisode({...program, tracks:program.tracks.slice(n)});
    last = await enqueue(client,userId,"documentary",program.end,fingerprint,scenes);
    if (last?.status !== "ready") break;
  }
  return last;
}

export function queueDocumentaries(userId: string, program: StoryProgram) {
  return withUserContext(userId, client=>queueNext(client,userId,program));
}

// Lock the opt-in and advance the calendar in the same transaction as the job.
// A full queue retries later. An empty period advances without inventing a film.
export async function scheduleNextStory(userId: string) {
  return withUserContext(userId, async client => {
    const { rows: [due] } = await client.query<{
      timezone: string; kind: StoryFilm; last_day: string; ready: boolean;
    }>(
      `select timezone, case when film_end <= month_end then 'documentary' else 'month' end as kind,
         least(film_end,month_end) as last_day,
         (now() at time zone timezone) >= least(film_end,month_end) + time '21:00' as ready
       from story_schedules s join users u on u.id=s.user_id
       where s.user_id=$1 and enabled and check_at <= now() for update of s skip locked`, [userId]
    );
    if (!due) return;
    let advance = false;
    if (due.ready) {
      const { items } = await readSources(client, userId, due.last_day, due.timezone);
      if (due.kind === "documentary") {
        const program = storyProgram(items,due.last_day);
        advance = !program.tracks.length || !!await queueNext(client,userId,program);
      } else {
        const film = makeStoryFilm(items, due.last_day, due.kind);
        advance = !film.days || !!await enqueue(client, userId, due.kind, due.last_day, film.fingerprint, film.scenes);
      }
    }
    await client.query(
      `update story_schedules set
         film_end = case when $2='documentary' then film_end + 180 else film_end end,
         month_end = case when $2='month' then (date_trunc('month', month_end::timestamp)
           + interval '2 months' - interval '1 day')::date else month_end end,
         check_at = now() + case when $3 then interval '1 minute' else interval '15 minutes' end
       where user_id=$1`, [userId, advance ? due.kind : null, due.ready]
    );
  });
}

export interface StoryJob {
  id: string;
  userId: string;
  attempts: number;
  scenes: StoryScene[];
}

export async function claimStoryExport(): Promise<StoryJob | null> {
  // The global dispatcher only sees routing data. All private content uses RLS.
  const claim = await withSystemContext(async client => {
    return (await client.query<Omit<StoryJob, "scenes"> & {expired:boolean}>(
      `with picked as (
         select id, attempts >= 3 as expired from story_exports where status='queued' or
           (status='rendering' and updated_at < now() - interval '20 minutes')
         order by created_at,id limit 1 for update skip locked
       )
       update story_exports e set status='rendering', attempts=least(e.attempts+1,3), updated_at=now()
       from picked where picked.id=e.id returning e.id,e.user_id as "userId",e.attempts,picked.expired`
    )).rows[0];
  });
  if (!claim) return null;
  const job=await withUserContext(claim.userId, async client => {
    const row = (await client.query<{ scenes: StoryScene[] }>(
      "select scenes from story_exports where user_id=$1 and id=$2 and status='rendering' and attempts=$3",
      [claim.userId, claim.id, claim.attempts]
    )).rows[0];
    return row ? { ...claim, scenes: row.scenes } : null;
  });
  if (job?.expired) {
    await finishStoryExport(job,null);
    return null;
  }
  return job;
}

export async function finishStoryExport(job: StoryJob, bytes: Buffer | null, skipped = 0, warnings: string[] = [], final?: StoryScene[]): Promise<void> {
  await withUserContext(job.userId, async client => {
    const program = job.scenes[0]?.program;
    if (program) await client.query("select pg_advisory_xact_lock(hashtextextended($1, 14))", [job.userId]);
    const updated = await client.query(
      `update story_exports set status=$4, bytes=$5, skipped=$6, updated_at=now(),
         scenes=jsonb_set(coalesce($8::jsonb,scenes #- '{0,program}'), '{0,warnings}', $7::jsonb)
       where user_id=$1 and id=$2 and status='rendering' and attempts=$3`,
      [job.userId, job.id, job.attempts, bytes ? "ready" : "failed", bytes, skipped, JSON.stringify(warnings),
        final ? JSON.stringify(final) : null]
    );
    if (updated.rowCount && program && program.tracks.length>1) {
      await queueNext(client,job.userId,{...program,tracks:program.tracks.slice(1)});
    }
  });
}

export async function getStoryMedia(
  userId: string, id: string, source: "entry" | "export"
): Promise<StoryMedia | null> {
  return withUserContext(userId, async client => (await client.query<StoryMedia>(
    source === "entry"
      ? "select mime,bytes from story_entries where user_id=$1 and id=$2 and bytes is not null"
      : "select 'video/mp4' as mime,bytes from story_exports where user_id=$1 and id=$2 and status='ready'",
    [userId, id]
  )).rows[0] ?? null);
}

export async function getStoryEvidencePath(userId: string, id: string): Promise<string | null> {
  return withUserContext(userId, async client => (await client.query<{ path: string }>(
    "select storage_path as path from evidences where user_id=$1 and id=$2 and kind in ('voice','video')",
    [userId,id]
  )).rows[0]?.path ?? null);
}
