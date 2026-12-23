import { withSystemContext, withUserContext } from "./client.js";

export type SocialPlatform = "instagram" | "x" | "threads";
export type SocialSourceKind = "text" | "video";
export type SocialDeliveryStatus = "queued" | "sending" | "published" | "failed" | "uncertain";

export interface SocialDelivery {
  id: string;
  userId: string;
  sourceKind: SocialSourceKind;
  sourceId: string;
  revisionId: string;
  platform: SocialPlatform;
  text: string;
  videoPath?: string;
  status: SocialDeliveryStatus;
  externalId?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

interface SocialDeliveryRow {
  id: string;
  user_id: string;
  draft_id: string | null;
  content_version_id: string | null;
  video_asset_id: string | null;
  video_render_id: string | null;
  platform: SocialPlatform;
  body: string;
  video_path: string | null;
  status: SocialDeliveryStatus;
  external_id: string | null;
  error_message: string | null;
  created_at: Date;
  updated_at: Date;
}

function mapDelivery(row: SocialDeliveryRow): SocialDelivery {
  return {
    id: row.id,
    userId: row.user_id,
    sourceKind: row.draft_id ? "text" : "video",
    sourceId: row.draft_id ?? row.video_asset_id!,
    revisionId: row.content_version_id ?? row.video_render_id!,
    platform: row.platform,
    text: row.body,
    videoPath: row.video_path ?? undefined,
    status: row.status,
    externalId: row.external_id ?? undefined,
    error: row.error_message ?? undefined,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export interface SocialDeliveryInput {
  sourceKind: SocialSourceKind;
  sourceId: string;
  revisionId: string;
  platforms: readonly SocialPlatform[];
  text: string;
  videoPath?: string;
}

/** Validate and store the submitted snapshots in one transaction with the source lock. */
export async function enqueueSocialDeliveries(
  userId: string,
  input: SocialDeliveryInput,
): Promise<SocialDelivery[] | null> {
  const { sourceKind, sourceId, revisionId, platforms, text, videoPath } = input;
  if (!platforms.length) return [];
  if (sourceKind === "text" && platforms.includes("instagram")) return null;
  if (sourceKind === "video" && platforms.includes("x")) return null;

  return withUserContext(userId, async (client) => {
    let checkedVideoPath: string | null = null;
    if (sourceKind === "text") {
      const source = await client.query(
        `select 1 from content_drafts d
         join content_versions v on v.draft_id = d.id and v.user_id = d.user_id
         where d.user_id = $1 and d.id = $2 and d.chosen_version_id = $3
           and d.status in ('ready_for_review', 'confirmed', 'published')
           and v.id = $3 and v.step = 'final' and jsonb_typeof(v.privacy_flags) = 'array'
           and v.text = $4 and btrim(v.text) <> ''
         for update of d`,
        [userId, sourceId, revisionId, text],
      );
      if (!source.rowCount) return null;
    } else {
      const source = await client.query<{ storage_path: string }>(
        `select r.storage_path from video_assets a
         join video_renders r on r.video_asset_id = a.id and r.user_id = a.user_id
         join publications p on p.user_id = a.user_id and p.video_asset_id = a.id and p.video_render_id = r.id
         where a.user_id = $1 and a.id = $2 and a.status = 'published'
           and r.id = $3 and r.kind = 'final' and p.status in ('published', 'edited')
           and ($4::text is null or r.storage_path = $4)
         for update of a`,
        [userId, sourceId, revisionId, videoPath ?? null],
      );
      checkedVideoPath = source.rows[0]?.storage_path ?? null;
      if (!checkedVideoPath) return null;
    }

    const [draftId, versionId, assetId, renderId] = sourceKind === "text"
      ? [sourceId, revisionId, null, null]
      : [null, null, sourceId, revisionId];
    await client.query(
      `insert into social_deliveries
         (user_id, draft_id, content_version_id, video_asset_id, video_render_id, platform, body, video_path)
       select $1, $2, $3, $4, $5, platform, $7, $8 from unnest($6::text[]) as platform
       on conflict do nothing`,
      [userId, draftId, versionId, assetId, renderId, platforms, text, checkedVideoPath],
    );
    const sourceColumn = sourceKind === "text" ? "draft_id" : "video_asset_id";
    const deliveries = await client.query<SocialDeliveryRow>(
      `select * from social_deliveries
       where user_id = $1 and ${sourceColumn} = $2 and platform = any($3::text[])
       order by platform`,
      [userId, sourceId, platforms],
    );
    return deliveries.rows.map(mapDelivery);
  });
}

export async function listSocialDeliveries(
  userId: string,
  sourceKind: SocialSourceKind,
  sourceId: string,
): Promise<SocialDelivery[]> {
  const sourceColumn = sourceKind === "text" ? "draft_id" : "video_asset_id";
  return withUserContext(userId, async (client) => {
    const result = await client.query<SocialDeliveryRow>(
      `select * from social_deliveries where user_id = $1 and ${sourceColumn} = $2 order by platform`,
      [userId, sourceId],
    );
    return result.rows.map(mapDelivery);
  });
}

/** Resolves the confirmed media while a worker is submitting it to the provider. */
export async function getSendingSocialVideo(userId: string, deliveryId: string): Promise<SocialDelivery | null> {
  return withUserContext(userId, async (client) => {
    const result = await client.query<SocialDeliveryRow>(
      `select d.* from social_deliveries d
       join video_renders r on r.id = d.video_render_id and r.video_asset_id = d.video_asset_id and r.user_id = d.user_id
       where d.user_id = $1 and d.id = $2 and d.status = 'sending'
         and r.kind = 'final' and r.storage_path = d.video_path`,
      [userId, deliveryId],
    );
    const row = result.rows[0];
    return row ? mapDelivery(row) : null;
  });
}

/** Worker-only cross-user claim using the same system role as the video queue. */
export async function claimSocialDeliveries(platforms: readonly SocialPlatform[], limit = 1): Promise<SocialDelivery[]> {
  if (!platforms.length) return [];
  return withSystemContext(async (client) => {
    const result = await client.query<SocialDeliveryRow>(
      `with claimed as (
         select id from social_deliveries where status = 'queued' and platform = any($1::text[])
         order by created_at, id limit $2::int for update skip locked
       )
       update social_deliveries d set status = 'sending', updated_at = now()
       from claimed where d.id = claimed.id returning d.*`,
      [platforms, limit],
    );
    return result.rows.map(mapDelivery);
  });
}

type SocialResult = { status: "published"; externalId: string } | { status: "failed" | "uncertain"; error: string };

export async function finishSocialDelivery(userId: string, id: string, result: SocialResult): Promise<boolean> {
  const { status } = result;
  return withUserContext(userId, async (client) => {
    const updated = await client.query(
      `update social_deliveries set status = $3, external_id = $4, error_message = $5, updated_at = now()
       where id = $1 and user_id = $2 and status = 'sending'`,
      [id, userId, status, status === "published" ? result.externalId : null, status === "published" ? null : result.error],
    );
    return updated.rowCount === 1;
  });
}

/** A worker may have sent the request before disappearing. Do not send it again. */
export async function recoverStaleSocialDeliveries(minutes = 30): Promise<number> {
  return withSystemContext(async (client) => {
    const updated = await client.query(
      `update social_deliveries
       set status = 'uncertain', error_message = 'Delivery interrupted; verify on the platform', updated_at = now()
       where status = 'sending' and updated_at < now() - make_interval(mins => $1::int)`,
      [minutes],
    );
    return updated.rowCount ?? 0;
  });
}
