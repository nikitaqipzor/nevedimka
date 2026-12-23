import { withSystemContext, withUserContext } from "./client.js";

export interface StudioUploadInput {
  id: string;
  mime: string;
  bytes: Buffer;
  caption: string;
  platforms: ("telegram" | "instagram" | "threads")[];
  channelId: string | null;
}

export interface StudioDelivery {
  id: string;
  uploadId: string;
  platform: string;
  status: string;
  caption: string;
  mime: string;
  externalId: string | null;
}

export interface StudioJob {
  id: string;
  userId: string;
  platform: string;
  caption: string;
  channelId: string | null;
  mime: string;
  bytes: Buffer;
}

export async function createStudioUpload(userId: string, input: StudioUploadInput): Promise<void> {
  const platforms = [...new Set(input.platforms)].sort();
  if (!platforms.length || (platforms.includes("telegram") && !input.channelId?.trim())) {
    throw new Error("STUDIO_INVALID_DESTINATION");
  }
  const params = [userId, input.id, input.mime, input.bytes, input.caption, input.channelId];
  await withUserContext(userId, async (client) => {
    const added = await client.query(
      `insert into studio_uploads (user_id, id, mime, bytes, caption, channel_id)
       values ($1,$2,$3,$4,$5,$6) on conflict (user_id,id) do nothing`, params,
    );
    if (added.rowCount === 0) {
      // A competing insert has committed. Compare its entire immutable submission.
      const existing = await client.query(
        `select 1 from studio_uploads u where user_id=$1 and id=$2 and mime=$3 and bytes=$4
         and caption=$5 and channel_id is not distinct from $6
         and array(select platform from studio_deliveries where user_id=$1 and upload_id=$2
                   order by platform collate "C") = $7::text[]`, [...params, platforms],
      );
      if (!existing.rowCount) throw new Error("STUDIO_UPLOAD_CONFLICT");
      return;
    }
    await client.query(
      `insert into studio_deliveries(user_id, upload_id, platform)
       select $1,$2,unnest($3::text[])`, [userId, input.id, platforms],
    );
  });
}

export async function listStudioDeliveries(userId: string): Promise<StudioDelivery[]> {
  return withUserContext(userId, async (client) => (await client.query<StudioDelivery>(
    `select d.id, d.upload_id as "uploadId", d.platform, d.status, u.caption, u.mime,
            d.external_id as "externalId"
     from studio_deliveries d join studio_uploads u on u.user_id=d.user_id and u.id=d.upload_id
     where d.user_id=$1 order by d.created_at desc, d.upload_id, d.platform`, [userId],
  )).rows);
}

export async function claimStudioDelivery(): Promise<StudioJob | null> {
  // A crashed sender may have reached the provider. Never requeue blindly.
  await withSystemContext(async client => {
    await client.query(`update studio_deliveries set status='uncertain', updated_at=now()
      where status='sending' and updated_at < now() - interval '30 minutes'`);
  });
  return withSystemContext(async (client) => (await client.query<StudioJob>(
    `with picked as (
       select id from studio_deliveries where status='queued'
       order by created_at,id limit 1 for update skip locked
     )
     update studio_deliveries d set status='sending', updated_at=now()
     from picked, studio_uploads u
     where d.id=picked.id and u.user_id=d.user_id and u.id=d.upload_id
     returning d.id,d.user_id as "userId",d.platform,u.caption,u.channel_id as "channelId",u.mime,u.bytes`,
  )).rows[0] ?? null);
}

export async function finishStudioDelivery(
  userId: string, id: string, status: "published" | "failed" | "uncertain", externalId: string | null,
): Promise<void> {
  await withUserContext(userId, async (client) => {
    const result = await client.query(
      `update studio_deliveries set status=$3, external_id=$4, updated_at=now()
       where user_id=$1 and id=$2 and status='sending' and $3 in ('published','failed','uncertain')`,
      [userId, id, status, externalId],
    );
    if (!result.rowCount) throw new Error("STUDIO_DELIVERY_NOT_SENDING");
  });
}

export async function getStudioMedia(userId: string, id: string): Promise<{bytes: Buffer; mime: string} | null> {
  return withUserContext(userId, async (client) => (await client.query<{bytes: Buffer; mime: string}>(
    `select u.bytes,u.mime from studio_deliveries d
     join studio_uploads u on u.user_id=d.user_id and u.id=d.upload_id
     where d.user_id=$1 and d.id=$2 and d.status='sending' and d.platform in ('instagram','threads')`,
    [userId, id],
  )).rows[0] ?? null);
}
