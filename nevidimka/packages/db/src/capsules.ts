import type { PoolClient } from "pg";
import { withSystemContext, withUserContext } from "./client.js";

export type CapsuleTerm = "week" | "month" | "halfYear" | "year";
export interface CapsuleInput {
  id: string;
  term: CapsuleTerm;
  letter: string;
  media: { mime: "image/jpeg" | "video/mp4"; bytes: Buffer } | null;
}

export interface CapsuleEnvelope {
  id: string;
  term: CapsuleTerm;
  timezone: string;
  createdAt: Date;
  deliverAt: Date;
  ready: boolean;
  opened: boolean;
}

interface Choice {
  term: CapsuleTerm;
  timezone: string;
  deliverAt: Date;
}

// Add calendar intervals to a local date first (Jan 31 + 1 month = Feb 28/29).
// Resolve the offset on the delivery day, including DST. Never trust a client clock.
async function choices(client: PoolClient, userId: string): Promise<Choice[]> {
  const result = await client.query<Choice>(
    `select term, timezone,
       (((now() at time zone timezone)::date + duration + interval '9 hours')
        at time zone timezone) as "deliverAt"
     from users cross join (values ('week', interval '7 days'), ('month', interval '1 month'),
       ('halfYear', interval '6 months'), ('year', interval '1 year')) as terms(term, duration)
     where id = $1 order by duration`, [userId]
  );
  return result.rows;
}

const fields = `id, term, timezone, created_at as "createdAt", deliver_at as "deliverAt",
  deliver_at <= now() as ready, opened_at is not null as opened`;

export function listCapsules(userId: string) {
  return withUserContext(userId, async client => {
    const items = await client.query<CapsuleEnvelope>(
      `select ${fields} from capsule_envelopes where user_id = $1
       order by deliver_at desc, id`, [userId]
    );
    return { items: items.rows, choices: await choices(client, userId) };
  });
}

export function countReadyCapsules(userId: string): Promise<number> {
  return withUserContext(userId, async client => {
    const result = await client.query<{ count: number }>(
      `select count(*)::int as count from capsule_envelopes
       where user_id = $1 and deliver_at <= now() and opened_at is null`, [userId]
    );
    return result.rows[0].count;
  });
}

// One snapshot statement. A later edit can replace the entire milestone list;
// names are not identifiers and a similarly named replacement is not evidence.
const snapshot = `with mission as (
    select id, title, status from missions where user_id = $1 and status = 'active'
    order by created_at desc limit 1
  ), pending as (
    select id, title, status, created_at from tasks where user_id = $1
      and status in ('planned','in_progress','partially_done','postponed')
    order by created_at desc, id limit 10
  ), goals as (
    select 'mission' as kind, id, title, status, 0 as position from mission
    union all
    select 'milestone', m.id, m.title, m.status, m.target_day
      from milestones m join mission on m.mission_id = mission.id
    union all
    select 'task', id, title, status, 100000 + row_number() over(order by created_at desc, id)
      from pending
  )
  select coalesce(jsonb_agg(to_jsonb(goals) - 'position' order by position, id), '[]') as goals
  from goals`;

export function sealCapsule(userId: string, input: CapsuleInput) {
  return withUserContext(userId, async client => {
    const choice = (await choices(client, userId)).find(item => item.term === input.term);
    if (!choice) return null;
    const result = await client.query<CapsuleEnvelope>(
      `insert into capsule_envelopes(user_id,id,term,timezone,deliver_at,next_attempt)
       values ($1,$2,$3,$4,$5,$5) on conflict (user_id,id) do nothing returning ${fields}`,
      [userId, input.id, input.term, choice.timezone, choice.deliverAt]
    );
    if (!result.rowCount) {
      // A retry after a lost response is a receipt lookup by request ID only.
      // Do not compare guesses against a sealed letter or re-snapshot edited goals.
      const existing = await client.query<CapsuleEnvelope>(
        `select ${fields} from capsule_envelopes where user_id = $1 and id = $2`, [userId, input.id]
      );
      return { item: existing.rows[0], repeated: true };
    }
    const { rows } = await client.query(snapshot, [userId]);
    await client.query(
      `insert into capsule_contents(user_id,id,deliver_at,letter,mime,media,goals)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [userId, input.id, choice.deliverAt, input.letter, input.media?.mime ?? null,
        input.media?.bytes ?? null, JSON.stringify(rows[0].goals)]
    );
    return { item: result.rows[0], repeated: false };
  });
}

export interface CapsuleGoal {
  kind: "mission" | "milestone" | "task";
  title: string;
  before: string;
  current: string | null;
  newTitle: string | null;
}

interface CapsuleProgress {
  goals: CapsuleGoal[];
  tasksDone: number;
  tasksCreated: number;
  reports: number;
}

async function compare(client: PoolClient, userId: string, id: string): Promise<CapsuleProgress | null> {
  const result = await client.query<CapsuleProgress>(
    `with opened as (
       select c.goals, e.created_at from capsule_envelopes e
       join capsule_contents c using (user_id, id, deliver_at)
       where e.user_id = $1 and e.id = $2 and e.deliver_at <= now() and e.opened_at is not null
     ), matched as (
       select goal, ord, coalesce(m.status,s.status,t.status) as status,
         coalesce(m.title,s.title,t.title) as title
       from opened, jsonb_array_elements(opened.goals) with ordinality as g(goal, ord)
       left join missions m on goal->>'kind' = 'mission' and m.user_id = $1 and m.id = (goal->>'id')::uuid
       left join milestones s on goal->>'kind' = 'milestone' and s.id = (goal->>'id')::uuid
         and s.mission_id in (select id from missions where user_id = $1)
       left join tasks t on goal->>'kind' = 'task' and t.user_id = $1 and t.id = (goal->>'id')::uuid
     )
     select coalesce((select jsonb_agg(jsonb_build_object(
         'kind',goal->>'kind','title',goal->>'title','before',goal->>'status',
         'current',status,'newTitle',nullif(title,goal->>'title')) order by ord) from matched),'[]') as goals,
       stats.done as "tasksDone", stats.total as "tasksCreated",
       (select count(*)::int from evidences where user_id = $1 and created_at >= opened.created_at) as reports
     from opened cross join lateral (
       select count(*)::int as total, count(*) filter (where status = 'done')::int as done
       from tasks where user_id = $1 and created_at >= opened.created_at
     ) stats`, [userId, id]
  );
  return result.rows[0] ?? null;
}

export function openCapsule(userId: string, id: string) {
  return withUserContext(userId, async client => {
    const envelope = await client.query<CapsuleEnvelope>(
      `update capsule_envelopes set opened_at = coalesce(opened_at, now())
       where user_id = $1 and id = $2 and deliver_at <= now() returning ${fields}`,
      [userId, id]
    );
    if (!envelope.rowCount) return null;
    const content = await client.query<{ letter: string; mime: "image/jpeg" | "video/mp4" | null }>(
      `select letter, mime from capsule_contents where user_id = $1 and id = $2 and deliver_at <= now()`,
      [userId, id]
    );
    const progress = await compare(client, userId, id);
    if (!progress || !content.rowCount) throw new Error("CAPSULE_INCOMPLETE");
    return { item: envelope.rows[0], ...content.rows[0], progress };
  });
}

export function capsuleMedia(userId: string, id: string) {
  return withUserContext(userId, async client => {
    const result = await client.query<{ media: Buffer; mime: string }>(
      `select media, mime from capsule_contents join capsule_envelopes using (user_id,id,deliver_at)
       where user_id = $1 and id = $2 and deliver_at <= now() and opened_at is not null and media is not null`,
      [userId, id]
    );
    return result.rows[0] ?? null;
  });
}

// A separate projection for opt-in AI. Never load the letter or file here.
export function capsuleProgress(userId: string, id: string) {
  return withUserContext(userId, client => compare(client, userId, id));
}

interface NoticeKey { userId: string; id: string }

// Only the trusted bot enumerates work across owners. No content or chat IDs.
export function listCapsuleNotices(): Promise<NoticeKey[]> {
  return withSystemContext(async client => {
    const result = await client.query<NoticeKey>(
      `select user_id as "userId", id from capsule_envelopes
       where notice in ('pending','sending') and next_attempt <= now()
         and deliver_at <= now() and opened_at is null order by next_attempt, id limit 100`
    );
    return result.rows;
  });
}

export function claimCapsuleNotice(key: NoticeKey) {
  return withUserContext(key.userId, async client => {
    // A stale sending lease may mean Telegram accepted a message. Never replay it blindly.
    const result = await client.query<{ notice: string; telegramId: string; attempts: number }>(
      `update capsule_envelopes e set
         notice = case when notice = 'sending' then 'uncertain' else 'sending' end,
         attempts = attempts + case when notice = 'sending' then 0 else 1 end,
         next_attempt = now() + interval '15 minutes'
       from users u where e.user_id = $1 and e.id = $2 and u.id = e.user_id
         and e.opened_at is null and e.deliver_at <= now() and e.next_attempt <= now()
         and (e.notice = 'sending' or (e.notice = 'pending' and attempts < 5))
       returning e.notice, u.telegram_id as "telegramId", e.attempts`, [key.userId, key.id]
    );
    return result.rows[0]?.notice === "sending" ? result.rows[0] : null;
  });
}

export type CapsuleNoticeResult = "sent" | "failed" | "uncertain" | "retry";

export function finishCapsuleNotice(key: NoticeKey, attempt: number, outcome: CapsuleNoticeResult, delay = 0) {
  return withUserContext(key.userId, async client => {
    const status = outcome === "retry" ? (attempt < 5 ? "pending" : "failed") : outcome;
    await client.query(
      `update capsule_envelopes set notice = $4, next_attempt = now() + $5 * interval '1 second'
       where user_id = $1 and id = $2 and attempts = $3 and notice = 'sending' and deliver_at <= now()`,
      [key.userId, key.id, attempt, status, Math.max(60 * 2 ** (attempt - 1), delay)]
    );
  });
}
