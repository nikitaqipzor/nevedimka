import { createHash, randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { withUserContext } from "./client.js";
import { CircleAccessError, throwCircleError } from "./circle-access.js";
export { CircleAccessError } from "./circle-access.js";
export * from "./circle-reports.js";

export type CircleAvatar = "owl" | "fox" | "cat";
export type CircleGift = "star" | "leaf" | "cup";
export type CircleLesson = "prepare" | "retry" | "check";
export type CircleMember = {
  id: string;
  nickname: string;
  avatar: CircleAvatar | null;
  owner: boolean;
  me: boolean;
};
export type CircleActivity = {
  id: string;
  authorId: string;
  kind: "goal" | "pair" | "lesson";
  title: string;
  target: number;
  partnerId: string | null;
  accepted: boolean;
  progress: { memberId: string; steps: number }[];
  gifts: { senderId: string; recipientId: string; gift: CircleGift }[];
};
export type CircleSummary = {
  id: string;
  title: string;
  count: number;
  owner: boolean;
};
export type CircleRoom = CircleSummary & {
  members: CircleMember[];
  expiresAt: string | null;
  activities: CircleActivity[];
  visits: { visitorId: string; hostId: string; at: string }[];
};
export type Circles = { rooms: CircleSummary[]; room: CircleRoom | null };
export type CircleReply = Circles & { code?: string; preview?: string };

export type CircleCommand =
  | { action: "create"; title: string; nickname: string; consent: true }
  | { action: "preview"; code: string }
  | { action: "join"; code: string; nickname: string; consent: true }
  | ({ roomId: string } & (
    | { action: "invite" | "revoke" }
    | { action: "leave" | "close"; confirmed: true }
    | { action: "remove"; memberId: string; confirmed: true }
    | { action: "avatar"; avatar: CircleAvatar | null }
    | { action: "visit"; memberId: string }
    | { action: "start"; kind: "goal"; title: string; target: number }
    | { action: "start"; kind: "pair"; title: string; target: number; memberId: string }
    | { action: "start"; kind: "lesson"; lesson: CircleLesson }
    | { action: "step" | "accept"; activityId: string }
    | { action: "discard"; activityId: string; confirmed: true }
    | { action: "gift"; memberId: string; activityId: string; gift: CircleGift }
  ));

// One snapshot, even during revocation. Every detail query is scoped via the
// current user's roster independently of RLS (including on a bootstrap role).
async function snapshot(client: PoolClient, roomId?: string): Promise<Circles> {
  const { rows } = await client.query<CircleRoom>(`
    with roster as materialized (select * from circle_roster())
    select me.room_id as id, me.title, me.is_owner as owner, to_jsonb(me.expires_at) as "expiresAt",
      (select count(*)::int from roster m where m.room_id = me.room_id) as count,
      case when me.room_id = $1 then array(
        select jsonb_build_object('id',m.member_id,'nickname',m.nickname,
          'avatar',m.avatar,'owner',m.is_owner,'me',m.is_me)
        from roster m where m.room_id = me.room_id order by m.is_owner desc, m.joined_at
      ) end as members,
      case when me.room_id = $1 then array(
        select jsonb_build_object('id',a.id,'kind',a.kind,'title',a.title,'target',a.target,
          'authorId',a.author_id,'partnerId',a.partner_id,'accepted',a.accepted,
          'progress',array(
            select jsonb_build_object('memberId',p.member_id,'steps',p.steps)
            from circle_progress p where p.room_id = me.room_id and p.activity_id = a.id
          ),
          'gifts',array(
            select jsonb_build_object('senderId',g.sender_id,'recipientId',g.recipient_id,'gift',g.gift)
            from circle_gifts g where g.room_id = me.room_id and g.activity_id = a.id
          ))
        from circle_activities a where a.room_id = me.room_id order by a.created_at desc
      ) end as activities,
      case when me.room_id = $1 then array(
        select jsonb_build_object('visitorId',v.visitor_id,'hostId',v.host_id,'at',v.visited_at)
        from circle_visits v where v.room_id = me.room_id and me.member_id in (v.host_id,v.visitor_id)
        order by v.visited_at desc
      ) end as visits
    from roster me where me.is_me order by me.joined_at desc
  `, [roomId ?? null]);
  const room = rows.find(row => row.id === roomId) ?? null;
  if (roomId && !room) throw new CircleAccessError("circle_denied");
  return {
    rooms: rows.map(({ id, title, owner, count }) => ({ id, title, owner, count })),
    room,
  };
}

export function readCircles(userId: string, roomId?: string) {
  return withUserContext(userId, client => snapshot(client, roomId));
}

function digest(code: string) {
  return createHash("sha256").update(code, "ascii").digest();
}

export async function changeCircle(userId: string, cmd: CircleCommand): Promise<CircleReply> {
  try {
    return await withUserContext(userId, async client => {
      if (!("roomId" in cmd)) {
        const { rows } = await client.query<{ result: { title?: string; roomId?: string } }>(
          "select circle_enter($1,$2,$3,$4,$5) as result",
          [cmd.action, cmd.action === "create" ? cmd.title : null,
            cmd.action === "preview" ? null : cmd.nickname, cmd.action === "create" ? null : digest(cmd.code),
            cmd.action !== "preview" && cmd.consent]
        );
        const { title, roomId } = rows[0].result;
        return { ...await snapshot(client, roomId), preview: title };
      }
      // Plain text exists only in this response. Reissuing rotates the digest.
      const code = cmd.action === "invite" ? randomBytes(32).toString("base64url") : undefined;
      const choice = cmd.action === "avatar" ? cmd.avatar : cmd.action === "gift" ? cmd.gift
        : cmd.action === "start" ? cmd.kind : null;
      await client.query("select circle_act($1,$2,$3,$4,$5,$6,$7,$8,$9)", [
        cmd.roomId, cmd.action, "memberId" in cmd ? cmd.memberId : null,
        "activityId" in cmd ? cmd.activityId : null, choice,
        cmd.action === "start" ? (cmd.kind === "lesson" ? cmd.lesson : cmd.title) : null,
        cmd.action === "start" ? (cmd.kind === "lesson" ? 1 : cmd.target) : null,
        code ? digest(code) : null, "confirmed" in cmd && cmd.confirmed,
      ]);
      const roomId = cmd.action === "leave" || cmd.action === "close" ? undefined : cmd.roomId;
      return { ...await snapshot(client, roomId), code };
    });
  } catch (error) {
    throwCircleError(error);
  }
}
