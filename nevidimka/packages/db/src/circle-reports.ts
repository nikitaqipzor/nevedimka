import { withUserContext } from "./client.js";
import { CircleAccessError, throwCircleError } from "./circle-access.js";

export type ReportReaction = "support" | "fire" | "clap";
export type ReportUpload = { mime: "image/jpeg" | "video/mp4" | "video/webm"; bytes: Buffer };
export type RoomReport = {
  id: string; memberId: string; result: string; note: string; mime: ReportUpload["mime"] | null;
  comments: { id: string; memberId: string; message: string }[];
  reactions: { memberId: string; kind: ReportReaction }[];
};
export type ReportDay = { day: string; memberId: string; steps: number; posted: boolean };
export type ReportBook = {
  today: string; since: string; days: ReportDay[]; reports: RoomReport[];
  tasks: { memberId: string; title: string | null; steps: number; lesson: boolean }[];
};
export type ReportCommand = { roomId: string } & (
  | { action: "publish"; day: string; result: string; note: string; consent: true; audience: string[]; file?: ReportUpload }
  | { action: "withdraw"; reportId: string; confirmed: true }
  | { action: "comment"; reportId: string; message: string }
  | { action: "removeComment"; reportId: string; commentId: string; confirmed: true }
  | { action: "react"; reportId: string; kind: ReportReaction | null }
);

// The summary covers the calendar grid, a week spanning two months, and
// the preceding comparison period. Only the selected day's feed has text.
export function readCircleReports(userId: string, roomId: string, day: string) {
  return withUserContext(userId, async client => {
    const { rows } = await client.query<ReportBook>(`
      with me as materialized (
        select id,room_id,(joined_at at time zone 'UTC')::date as since
        from circle_members where user_id=$1 and room_id=$2
      ), posts as materialized (
        select r.id,r.day,r.member_id from circle_reports r join me on r.room_id=me.room_id
          and me.id=any(r.audience)
        where r.day between $3::date - 62 and $3::date + 37
      ), tally as (
        select d.day,d.member_id,sum(d.steps)::int as steps from circle_daily_steps d
          join me on d.room_id=me.room_id
          where d.day between $3::date - 62 and $3::date + 37
          group by d.day,d.member_id
      )
      select me.since, (now() at time zone 'UTC')::date as today,
        array(select jsonb_build_object('day',coalesce(t.day,p.day),'memberId',coalesce(t.member_id,p.member_id),
          'steps',coalesce(t.steps,0),'posted',p.id is not null)
          from tally t full join posts p using(day,member_id) order by 1) as days,
        array(select jsonb_build_object('memberId',d.member_id,'steps',d.steps,'title',a.title,
            'lesson',coalesce(a.kind='lesson',false))
          from circle_daily_steps d left join circle_activities a on a.room_id=d.room_id and a.id=d.activity_id
          where d.room_id=me.room_id and d.day=$3::date order by d.activity_id) as tasks,
        array(select jsonb_build_object('id',r.id,'memberId',r.member_id,'result',r.result,'note',r.note,'mime',r.mime,
          'comments',array(select jsonb_build_object('id',c.id,'memberId',c.member_id,'message',c.message)
            from circle_comments c where c.room_id=me.room_id and c.report_id=r.id order by c.created_at),
          'reactions',array(select jsonb_build_object('memberId',v.member_id,'kind',v.kind)
            from circle_reactions v where v.room_id=me.room_id and v.report_id=r.id order by v.member_id))
          from posts p join circle_reports r on r.id=p.id and r.room_id=me.room_id
          where p.day=$3::date order by r.created_at desc) as reports
      from me
    `, [userId,roomId,day]);
    if (!rows[0]) throw new CircleAccessError("circle_denied");
    return rows[0];
  });
}

export function readReportFile(userId: string, roomId: string, reportId: string) {
  return withUserContext(userId, async client => {
    const { rows } = await client.query<ReportUpload>(`
      select r.mime,r.media as bytes from circle_reports r
      join circle_members m on m.room_id=r.room_id and m.id=any(r.audience)
      where m.user_id=$1 and r.room_id=$2 and r.id=$3 and r.media is not null
    `, [userId,roomId,reportId]);
    return rows[0] ?? null;
  });
}

export async function changeReport(userId: string, cmd: ReportCommand): Promise<string> {
  try {
    return await withUserContext(userId, async client => {
      const post = cmd.action === "publish" ? cmd : null;
      const body = cmd.action === "comment" ? cmd.message : cmd.action === "react" ? cmd.kind : post?.result;
      const { rows } = await client.query<{ id: string }>(
        "select circle_report_act($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) as id", [
          cmd.roomId, cmd.action, "reportId" in cmd ? cmd.reportId : null,
          "commentId" in cmd ? cmd.commentId : null, post?.day, body, post?.note,
          post?.file?.mime, post?.file?.bytes, post?.consent ?? ("confirmed" in cmd && cmd.confirmed),
          post ? [...post.audience].sort() : null,
        ]
      );
      return rows[0].id;
    });
  } catch (e) {
    throwCircleError(e);
  }
}
