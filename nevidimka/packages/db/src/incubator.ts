import type { Idea } from "@nevidimka/shared-types";
import { withUserContext } from "./client.js";

export interface IncubatorAnalysis {
  category: "Бизнес" | "Творчество" | "Игры" | "Личная цель" | "Другое";
  title: string;
  goal: string;
  options: { approach: string; tradeoff: string }[];
  risks: { problem: string; mitigation: string }[];
  resources: { time: string; budget: string; needs: string };
  stages: { action: string; outcome: string }[];
  tasks: { title: string; minutes: number }[];
}

export interface IncubatorReview {
  reviewId: string;
  analysis: IncubatorAnalysis;
  planned: Record<number, string>; // task index -> local date of the plan
}

export async function saveIncubatorIdea(userId: string, text: string) {
  return withUserContext(userId, async (client) => {
    // Two taps or a retry after a lost response must resolve to the same inbox item.
    await client.query("select id from users where id = $1 for update", [userId]);
    const fields = 'id, user_id as "userId", text, status, created_at as "createdAt"';
    const existing = await client.query<Idea>(
      `select ${fields} from ideas where user_id = $1 and status = 'inbox'
       and btrim(text) = $2 order by created_at desc, id limit 1`,
      [userId, text]
    );
    if (existing.rows[0]) return { idea: existing.rows[0], created: false };
    const { rows } = await client.query<Idea>(
      `insert into ideas (user_id, text) values ($1, $2) returning ${fields}`, [userId, text]
    );
    return { idea: rows[0], created: true };
  });
}

export async function listIncubatorReviews(userId: string) {
  return withUserContext(userId, async (client) => {
    const { rows } = await client.query<{ ideaId: string }>(
      `select r.idea_id as "ideaId" from idea_incubator r
       join ideas i on i.id = r.idea_id and i.user_id = r.user_id
       where r.user_id = $1 and r.analysis is not null and i.status = 'inbox'`, [userId]
    );
    return rows.map(row => row.ideaId);
  });
}

type ReviewClaim =
  | { state: "unavailable" | "busy" }
  | { state: "ready"; review: IncubatorReview }
  | { state: "claimed"; reviewId: string; text: string };

export async function claimIncubatorReview(userId: string, ideaId: string): Promise<ReviewClaim> {
  return withUserContext(userId, async (client) => {
    const { rows: [idea] } = await client.query<{ text: string }>(
      `select i.text from ideas i
       where i.user_id = $1 and i.id = $2 and i.status = 'inbox'
       and not exists (select 1 from privacy_flags f where f.user_id = $1
         and f.entity_type = 'idea' and f.entity_id = i.id)
       for update`, [userId, ideaId]
    );
    if (!idea) return { state: "unavailable" };
    // Release the transaction before calling AI. An interrupted process cannot
    // strand the idea, and a late answer cannot supersede the next attempt.
    const { rows: [claim] } = await client.query<{ review_id: string }>(
      `insert into idea_incubator (user_id, idea_id, lease_until)
       values ($1, $2, now() + interval '3 minutes')
       on conflict (user_id, idea_id) do update
         set review_id = excluded.review_id, lease_until = excluded.lease_until
       where idea_incubator.analysis is null
         and (idea_incubator.lease_until is null or idea_incubator.lease_until <= now())
       returning review_id`, [userId, ideaId]
    );
    if (claim) return { state: "claimed", reviewId: claim.review_id, text: idea.text };
    const { rows: [review] } = await client.query<IncubatorReview>(
      `select review_id as "reviewId", analysis, planned from idea_incubator
       where user_id = $1 and idea_id = $2 and analysis is not null`, [userId, ideaId]
    );
    return review ? { state: "ready", review } : { state: "busy" };
  });
}

export async function finishIncubatorReview(
  userId: string, ideaId: string, reviewId: string, analysis: IncubatorAnalysis | null
) {
  return withUserContext(userId, async (client) => {
    const { rows } = await client.query<IncubatorReview>(
      `update idea_incubator set analysis = $4, lease_until = null
       where user_id = $1 and idea_id = $2 and review_id = $3 and analysis is null
         and lease_until is not null
       returning review_id as "reviewId", analysis, planned`,
      [userId, ideaId, reviewId, analysis]
    );
    return analysis ? rows[0] ?? null : null;
  });
}

function taskKey(title: string) {
  return title.trim().replace(/\s+/g, " ").toLowerCase();
}

type Transfer =
  | { state: "unavailable" | "invalid" | "plan_required" }
  | { state: "ready"; added: number; planned: IncubatorReview["planned"] };

export async function planIncubatorTasks(
  userId: string, ideaId: string, reviewId: string, indexes: number[], date: string
): Promise<Transfer> {
  return withUserContext(userId, async (client) => {
    const { rows: [review] } = await client.query<IncubatorReview>(
      `select r.review_id as "reviewId", r.analysis, r.planned from idea_incubator r
       join ideas i on i.id = r.idea_id and i.user_id = r.user_id
       where r.user_id = $1 and r.idea_id = $2 and r.review_id = $3
         and i.status = 'inbox' and r.analysis is not null for update of r`,
      [userId, ideaId, reviewId]
    );
    if (!review) return { state: "unavailable" };
    const { analysis, planned } = review;
    if (!indexes.length || indexes.length > 3 || new Set(indexes).size !== indexes.length ||
        indexes.some(i => !Number.isInteger(i) || !analysis.tasks[i])) return { state: "invalid" };
    const pending = indexes.filter(i => !planned[i]);
    if (!pending.length) return { state: "ready", added: 0, planned };

    // /today lists tasks only once a main task exists. Lock that plan exactly
    // as savePlannedTasks does, but never replace its main task or summary.
    const { rows: [plan] } = await client.query<{ id: string; mission_id: string }>(
      `select p.id, m.id as mission_id from daily_plans p
       join missions m on m.user_id = p.user_id and m.status = 'active'
       where p.user_id = $1 and p.date = $2 and p.main_task_id is not null
       for update of p`, [userId, date]
    );
    if (!plan) return { state: "plan_required" };
    const { rows } = await client.query<{ title: string }>(
      "select title from tasks where user_id = $1 and daily_plan_id = $2", [userId, plan.id]
    );
    const existing = new Set(rows.map(row => taskKey(row.title)));
    let added = 0;
    for (const i of pending) {
      const { title, minutes } = analysis.tasks[i];
      const key = taskKey(title);
      if (!existing.has(key)) {
        await client.query(
          `insert into tasks (user_id, daily_plan_id, mission_id, title, is_main_task, estimate_minutes)
           values ($1, $2, $3, $4, false, $5)`, [userId, plan.id, plan.mission_id, title, minutes]
        );
        existing.add(key);
        added++;
      }
      planned[i] = date;
    }
    await client.query(
      "update idea_incubator set planned = $4 where user_id = $1 and idea_id = $2 and review_id = $3",
      [userId, ideaId, reviewId, planned]
    );
    return { state: "ready", added, planned };
  });
}
