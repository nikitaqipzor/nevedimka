import { withSystemContext, withUserContext } from "./client.js";
import type { StoryFilm } from "./story.js";

export function setStorySchedule(userId: string, enabled: boolean) {
  return withUserContext(userId, async client => {
    if (!enabled) {
      await client.query("update story_schedules set enabled=false where user_id=$1", [userId]);
      return;
    }
    // The first documentary covers the program's first 180 days. If the
    // program is older, offer the most recent 180 days, without a backlog.
    await client.query(
      `insert into story_schedules(user_id, enabled, month_end, film_end)
       select id, true, (date_trunc('month', now() at time zone timezone)
         + interval '1 month' - interval '1 day')::date,
         greatest(day0_date + 179, (now() at time zone timezone)::date)
       from users where id=$1
       on conflict(user_id) do update set enabled=true, check_at=now(),
         month_end=greatest(story_schedules.month_end, excluded.month_end),
         film_end=greatest(story_schedules.film_end, excluded.film_end)
       where not story_schedules.enabled`, [userId]
    );
  });
}

export function readStorySchedule(userId: string) {
  return withUserContext(userId, async client => {
    const { rows: [schedule] } = await client.query<{ month: string; documentary: string }>(
      `select month_end as month, film_end as documentary from story_schedules
       where user_id=$1 and enabled`, [userId]
    );
    const { rows: archive } = await client.query<{
      id: string; kind: StoryFilm; end: string; status: string; skipped: number; title?: string;
    }>(
      `select id, kind, end_day as "end", status, skipped, scenes->0->>'text' as title from story_exports
       where user_id=$1 order by created_at desc limit 12`, [userId]
    );
    return { schedule: schedule ?? null, archive };
  });
}

// The global scan only returns user ids. Read personal content inside RLS.
export function dueStoryOwners() {
  return withSystemContext(async client => (await client.query<{ user_id: string }>(
    "select user_id from story_schedules where enabled and check_at<=now() order by check_at limit 50"
  )).rows.map(row => row.user_id));
}
