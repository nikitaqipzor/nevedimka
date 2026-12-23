import type { PoolClient } from "pg";
import { withUserContext } from "./client.js";

export const PROFILE_MAP_CATEGORIES = [
  "interests", "skills", "achievements", "values", "ambitions", "learning", "decisions", "productivity",
] as const;
export type ProfileMapCategory = typeof PROFILE_MAP_CATEGORIES[number];

export interface ProfileMapFact {
  category: ProfileMapCategory;
  text: string;
}

export interface ProfileMapRef {
  id: string;
  revision: number;
}

export interface ProfileMapEntry extends ProfileMapFact, ProfileMapRef {
  origin: "manual" | "reviewed";
  recordedAt: Date;
}

export interface ProfileMapChange extends ProfileMapEntry {
  eventId: string;
  previous: ProfileMapFact | null;
}

const fields = `e.id, e.origin, v.revision, v.category, v.body as text, v.recorded_at as "recordedAt"`;
const current = `select ${fields} from profile_map_entries e
  join profile_map_versions v on v.user_id=e.user_id and v.entry_id=e.id and v.revision=e.revision
  where e.user_id=$1`;

export function listProfileMap(userId: string) {
  return withUserContext(userId, async (client) =>
    (await client.query<ProfileMapEntry>(`${current} order by v.event_id desc`, [userId])).rows);
}

export function listProfileMapChanges(userId: string, before: string | null) {
  return withUserContext(userId, async (client) => {
    const pageSize = 30;
    const { rows } = await client.query<ProfileMapChange>(
      `select ${fields}, v.event_id::text as "eventId",
        case when p.revision is not null then json_build_object('category', p.category, 'text', p.body) end as previous
       from profile_map_versions v
       join profile_map_entries e on e.user_id=v.user_id and e.id=v.entry_id
       left join profile_map_versions p on p.user_id=v.user_id and p.entry_id=v.entry_id and p.revision=v.revision-1
       where v.user_id=$1 and ($2::bigint is null or v.event_id < $2)
       order by v.event_id desc limit $3`, [userId, before, pageSize + 1]);
    return {
      changes: rows.slice(0, pageSize),
      next: rows.length > pageSize ? rows[pageSize - 1].eventId : null,
    };
  });
}

// The revision is part of consent. Never silently substitute a newer version,
// skip an inaccessible row, or include an entry outside the selected set.
async function selectedFacts(client: PoolClient, userId: string, refs: ProfileMapRef[]) {
  if (!refs.length || refs.length > 8 || new Set(refs.map((ref) => ref.id)).size !== refs.length) return null;
  const { rows } = await client.query<ProfileMapEntry>(
    `${current} and e.id=any($2::uuid[]) order by e.id for share of e`, [userId, refs.map((ref) => ref.id)]);
  const result: ProfileMapFact[] = [];
  for (const ref of refs) {
    const match = rows.find((row) => row.id === ref.id && row.revision === ref.revision);
    if (!match) return null;
    result.push({ category: match.category, text: match.text });
  }
  return result;
}

export function selectProfileMapFacts(userId: string, refs: ProfileMapRef[]) {
  return withUserContext(userId, (client) => selectedFacts(client, userId, refs));
}

async function recordVersion(
  client: PoolClient, userId: string, ref: ProfileMapRef, fact: ProfileMapFact
) {
  await client.query(
    `insert into profile_map_versions (user_id, entry_id, revision, category, body)
     values ($1, $2, $3, $4, $5)`, [userId, ref.id, ref.revision, fact.category, fact.text]);
  const { rows } = await client.query<ProfileMapEntry>(`${current} and e.id=$2`, [userId, ref.id]);
  return rows[0];
}

export function addProfileMapEntry(userId: string, fact: ProfileMapFact, reviewedSources?: ProfileMapRef[]) {
  return withUserContext(userId, async (client) => {
    if (reviewedSources && !await selectedFacts(client, userId, reviewedSources)) return null;
    const { rows } = await client.query<ProfileMapRef>(
      `insert into profile_map_entries (user_id, origin) values ($1, $2) returning id, revision`,
      [userId, reviewedSources ? "reviewed" : "manual"]);
    return recordVersion(client, userId, rows[0], fact);
  });
}

export function editProfileMapEntry(userId: string, ref: ProfileMapRef, fact: ProfileMapFact) {
  return withUserContext(userId, async (client) => {
    const { rows } = await client.query<ProfileMapRef>(
      `update profile_map_entries set revision=revision+1
       where user_id=$1 and id=$2 and revision=$3 returning id, revision`, [userId, ref.id, ref.revision]);
    return rows.length ? recordVersion(client, userId, rows[0], fact) : null;
  });
}

export function removeProfileMapEntry(userId: string, ref: ProfileMapRef) {
  return withUserContext(userId, async (client) => {
    const result = await client.query(
      `delete from profile_map_entries where user_id=$1 and id=$2 and revision=$3`,
      [userId, ref.id, ref.revision]);
    return result.rowCount === 1;
  });
}
