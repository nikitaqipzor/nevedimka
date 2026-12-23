import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import pg from "pg";
import { changeCircle, CircleAccessError, readCircles, type CircleCommand } from "../src/circles.js";
import { closePool, getPool, withUserContext } from "../src/client.js";
import { changeReport, readCircleReports, readReportFile } from "../src/circle-reports.js";

// The suite's DATABASE_URL is the test administrator. No migrations or fixtures
// run in that database. Use a fresh NOLOGIN role via PostgreSQL startup options.
test("закрытые комнаты: изоляция, приглашения, парные задания и ограничения", async () => {
  const adminUrl = process.env.DATABASE_URL;
  assert.ok(adminUrl, "Нужна отдельная тестовая БД");
  const id = randomUUID().replaceAll("-", "");
  const name = "circle_test_" + id;
  const role = "circle_role_" + id;
  const url = new URL(adminUrl);
  url.pathname = "/" + name;
  const admin = new pg.Client({ connectionString: adminUrl });
  const fixtures = new pg.Client({ connectionString: url.toString() });
  await admin.connect();
  let created = false, granted = false;
  try {
    await admin.query(`create database ${name}`);
    created = true;
    await fixtures.connect();
    const migrations = join(import.meta.dirname, "..", "migrations");
    for (const file of readdirSync(migrations).filter(f => f.endsWith(".sql")).sort()) {
      await fixtures.query(readFileSync(join(migrations, file), "utf8"));
    }
    await fixtures.query(`create role ${role} nologin nosuperuser nobypassrls`);
    granted = true;
    await fixtures.query(`grant usage on schema public to ${role};
      grant select, insert, update, delete on all tables in schema public to ${role}`);
    const users = (await fixtures.query<{ id: string }>(
      "insert into users(telegram_id) select 'private-' || n from generate_series(1,12) n returning id"
    )).rows.map(row => row.id);
    const [a,b,c,d] = users;
    url.searchParams.set("options", "-c role=" + role);
    process.env.DATABASE_URL = url.toString();
    const act = (user: string, command: CircleCommand) => changeCircle(user, command);
    const denied = (p: Promise<unknown>, reason = "circle_denied") =>
      assert.rejects(p, (e: unknown) => e instanceof CircleAccessError && e.message === reason);
    const issue = async (roomId: string) => {
      const r = await act(a, { action: "invite", roomId });
      assert.ok(r.code && r.code.length === 43);
      return r.code;
    };
    const enter = (user: string, code: string, nickname: string) =>
      act(user, { action: "join", code, nickname, consent: true });

    await withUserContext(a, async client => {
      const current = (await client.query("select current_user, rolsuper, rolbypassrls from pg_roles where rolname=current_user")).rows[0];
      assert.deepEqual(current, { current_user: role, rolsuper: false, rolbypassrls: false });
    });
    assert.deepEqual(await readCircles(a), { rooms: [], room: null });
    const first = (await act(a, { action: "create", title: "Чтение", nickname: "Маяк", consent: true })).room!;
    const roomId = first.id;
    const owner = first.members[0].id;
    assert.equal(first.members[0].avatar, null);
    assert.notEqual(owner, a);
    assert.equal((await getPool().query("select * from circle_roster()")).rowCount, 0);
    assert.equal((await getPool().query("select * from circle_members")).rowCount, 0);
    await assert.rejects(getPool().query(
      "select circle_enter('create','Комната','Гость',null,true)"
    ), /circle_denied/);
    // A DB login with no application table grants cannot use the definer's
    // rights even if it knows a real actor ID and sets the context variable.
    await fixtures.query("begin");
    try {
      await fixtures.query(`revoke all on circle_members from ${role}; set local role ${role}`);
      await fixtures.query("select set_config('app.current_user_id',$1,true)", [a]);
      assert.equal((await fixtures.query("select * from circle_roster()")).rowCount, 0);
      await assert.rejects(fixtures.query(
        "select circle_enter('create','Комната','Гость',null,true)"
      ), /circle_denied/);
    } finally {
      await fixtures.query("rollback");
    }
    const second = (await act(a, { action: "create", title: "Бег", nickname: "Кедр", consent: true })).room!;
    assert.notEqual(owner, second.members[0].id);
    await denied(readCircles(b, roomId));
    const expired = await issue(roomId);
    await fixtures.query("update circle_invites set expires_at = now() - interval '1 second' where room_id=$1", [roomId]);
    await denied(enter(b, expired, "Север"), "circle_invalid");
    const revoked = await issue(roomId);
    await act(a, { action: "revoke", roomId });
    await denied(enter(b, revoked, "Север"), "circle_invalid");
    const rotated = await issue(roomId);
    const code = await issue(roomId);
    const stored = (await fixtures.query("select code_hash from circle_invites where room_id=$1", [roomId])).rows[0];
    assert.equal(stored.code_hash.length, 32);
    await assert.rejects(withUserContext(b, client =>
      client.query("select circle_enter('preview',null,null,$1,false)", [stored.code_hash])
    ), /circle_invalid/);
    await denied(enter(b, rotated, "Север"), "circle_invalid");
    const peek = await act(b, { action: "preview", code });
    assert.deepEqual(peek, { rooms: [], room: null, preview: "Чтение" });
    await denied(readCircles(b, roomId));
    await denied(enter(b, code, "Маяк"), "circle_name");
    await denied(act(b, { action: "join", code, nickname: "Север", consent: false } as unknown as CircleCommand));
    const joined = (await enter(b, code, "Север")).room!;
    const friend = joined.members.find(m => m.me)!.id;
    const day = new Date().toISOString().slice(0,10);
    const post = { action: "publish", day, roomId, audience:joined.members.map(m=>m.id), result: "Разобрал главу", note: "Готов обсудить",
      consent: true, file: { mime: "image/jpeg", bytes: Buffer.from("fixture") } } as const;
    await denied(changeReport(b, { ...post, consent: false } as unknown as typeof post), "circle_report_day");
    await denied(changeReport(b, { ...post, day: "2099-12-31" }), "circle_report_day");
    await denied(changeReport(b, { ...post, roomId: second.id }));
    const competing = await Promise.allSettled([changeReport(a,post),changeReport(a,post)]);
    assert.equal(competing.filter(r => r.status === "fulfilled").length,1);
    const reportId = (await readCircleReports(b,roomId,day)).reports[0].id;
    const thread = { roomId,reportId };
    assert.deepEqual(await readReportFile(b,roomId,reportId),post.file);
    assert.equal(await readReportFile(a,second.id,reportId),null);
    assert.equal((await readCircleReports(a,second.id,day)).reports.length,0);
    await denied(readCircleReports(c,roomId,day));
    await denied(changeReport(a,{ ...thread,action:"react",kind:"fire" }));
    await denied(changeReport(b,{ ...thread,action:"withdraw",confirmed:true }));
    await denied(changeReport(a,{ ...thread,roomId:second.id,action:"comment",message:"В другую комнату" }));
    const commentId = await changeReport(b,{ ...thread,action:"comment",message:"Класс!" });
    await changeReport(b,{ ...thread,action:"react",kind:"support" });
    await changeReport(b,{ ...thread,action:"react",kind:"clap" });
    const view = (await readCircleReports(a,roomId,day)).reports[0];
    assert.deepEqual(view.reactions,[{memberId:friend,kind:"clap"}]);
    assert.equal(view.comments[0].message,"Класс!");
    assert.ok(!JSON.stringify(view).includes("fixture"));
    await changeReport(b,{ ...thread,action:"removeComment",commentId,confirmed:true });
    await changeReport(b,{ ...thread,action:"react",kind:null });
    assert.equal((await readCircleReports(a,roomId,day)).reports[0].comments.length,0);
    assert.equal((await readCircleReports(a,roomId,day)).reports[0].reactions.length,0);
    await changeReport(b,{ ...thread,action:"comment",message:"Спасибо!" });
    await changeReport(b,{ ...thread,action:"react",kind:"fire" });
    assert.ok(![a,b,code,"private-"].some(value => JSON.stringify(joined).includes(value)));
    await denied(enter(c, code, "Друг"), "circle_invalid");
    await denied(act(b, { action: "invite", roomId }));
    await denied(act(b, { action: "close", roomId, confirmed: true }));
    await denied(act(b, { action: "remove", memberId: owner, roomId, confirmed: true }));
    await denied(act(a, { action: "leave", roomId, confirmed: true }));
    const oneCode = await issue(roomId);
    const race = await Promise.allSettled([enter(c, oneCode, "Луна"), enter(d, oneCode, "Вега")]);
    assert.equal(race.filter(res => res.status === "fulfilled").length, 1);
    const third = race[0].status === "fulfilled" ? c : d;
    const outsider = third === c ? d : c;
    // Someone who joined after publication has no access even with the UUID.
    assert.equal((await readCircleReports(third,roomId,day)).reports.length,0);
    assert.equal(await readReportFile(third,roomId,reportId),null);
    await denied(changeReport(third,{ ...thread,action:"comment",message:"Чужая ветка" }));
    await withUserContext(third,async client => {
      for (const table of ["circle_reports","circle_comments","circle_reactions"]) {
        assert.equal((await client.query("select * from " + table)).rowCount,0);
      }
    });
    await denied(changeReport(third,post),"circle_audience_changed");
    const audience = (await readCircles(third,roomId)).room!.members.map(m=>m.id);
    const temporary = await changeReport(third,{ ...post,audience,file:undefined });
    await denied(changeReport(b,{ roomId,reportId:temporary,action:"withdraw",confirmed:true }));
    await changeReport(third,{roomId,reportId:temporary,action:"withdraw",confirmed:true});
    assert.equal((await readCircleReports(third,roomId,day)).reports.length,0);
    assert.equal((await readCircles(b, roomId)).room!.expiresAt, null);

    await denied(act(a, { action: "visit", roomId, memberId: friend }));
    await act(b, { action: "avatar", roomId, avatar: "fox" });
    await denied(act(a, { action: "visit", roomId: second.id, memberId: friend }));
    await act(a, { action: "visit", roomId, memberId: friend });
    assert.equal((await readCircles(b, roomId)).room!.visits.length, 1);
    assert.equal((await readCircles(third, roomId)).room!.visits.length, 0);
    await act(b, { action: "avatar", roomId, avatar: null });
    assert.equal((await readCircles(a, roomId)).room!.visits.length, 0);

    const pair = { action: "start", kind: "pair", roomId, title: "Пробежка", target: 1, memberId: friend } as const;
    await denied(act(a, { ...pair, roomId: second.id }));
    await denied(act(a, { ...pair, memberId: owner }));
    const activityId = (await act(a, pair)).room!.activities[0].id;
    const step = { action: "step", roomId, activityId } as const;
    const gift = { action: "gift", roomId, activityId, memberId: friend, gift: "star" } as const;
    await denied(act(a, step), "circle_wait");
    await denied(act(third, { ...step, action: "accept" }));
    await act(b, { ...step, action: "accept" });
    await denied(act(third, step));
    await denied(act(a, { ...step, roomId: second.id }));
    await act(b, step);
    await denied(act(a, gift), "circle_reward");
    await act(a, step);
    await denied(act(a, step), "circle_done");
    await denied(act(b, gift), "circle_reward");
    await act(a, gift);
    await denied(act(a, gift), "circle_duplicate");
    await denied(act(outsider, step));
    const lesson = await act(b, { action: "start", roomId, kind: "lesson", lesson: "check" });
    const study = { ...step, activityId: lesson.room!.activities[0].id };
    await act(b, study);
    await act(a, study);
    await denied(act(a, study), "circle_done");
    const goal = await act(a, { action: "start", roomId, kind: "goal", title: "Вместе", target: 2 });
    const next = { ...step, activityId: goal.room!.activities[0].id };
    await act(a, next);
    const attempts = await Promise.allSettled([act(a, next), act(b, next)]);
    assert.equal(attempts.filter(res => res.status === "fulfilled").length, 1);
    await denied(act(third, { ...next, action: "discard", confirmed: true }));
    await act(a, { ...next, action: "discard", confirmed: true });
    const longGoal = (await act(a, { action: "start", roomId: second.id, kind: "goal", title: "Шаги", target: 3 })).room!.activities[0];
    const addStep = { ...step, roomId: second.id, activityId: longGoal.id };
    await act(a, addStep);
    const result = await act(a, addStep);
    assert.equal(result.room!.activities[0].progress[0].steps, 2);
    const ledger = await readCircleReports(a,second.id,day);
    assert.deepEqual(ledger.days,[{day,memberId:second.members[0].id,steps:2,posted:false}]);
    assert.equal(ledger.tasks[0].title,"Шаги");
    assert.equal((await readCircleReports(a,roomId,day)).days.reduce((n,x)=>n+x.steps,0),6);
    await withUserContext(outsider,async client => {
      assert.equal((await client.query("select * from circle_daily_steps")).rowCount,0);
    });
    await withUserContext(b,async client => {
      assert.equal((await client.query("delete from circle_reports")).rowCount,0);
      assert.equal((await client.query("update circle_daily_steps set steps=10")).rowCount,0);
    });
    const start = { action: "start", roomId: second.id, kind: "lesson", lesson: "retry" } as const;
    for (let n = 1; n < 24; n++) await act(a, start);
    await denied(act(a, start), "circle_tasks");

    // Exercise raw SQL on a role with table grants, not only the API.
    const pending = await issue(roomId);
    await withUserContext(outsider, async client => {
      for (const table of ["circle_rooms","circle_members","circle_invites","circle_activities","circle_progress","circle_gifts","circle_visits"]) {
        assert.equal((await client.query("select * from " + table)).rowCount, 0);
      }
      assert.equal((await client.query("select * from circle_roster()")).rowCount, 0);
    });
    await withUserContext(b, async client => {
      assert.equal((await client.query("select * from circle_members")).rowCount, 1);
      assert.equal((await client.query("select * from circle_invites")).rowCount, 0);
      assert.equal((await client.query("select * from circle_gifts")).rowCount, 1);
      assert.equal((await client.query("delete from circle_members")).rowCount, 0);
      assert.equal((await client.query("update circle_activities set target=100")).rowCount, 0);
    });
    await assert.rejects(withUserContext(outsider, client => client.query(
      "insert into circle_members(room_id,user_id,nickname) values ($1,$2,'Чужой')", [roomId,outsider]
    )), { code: "42501" });
    await act(a, { action: "remove", roomId, memberId: friend, confirmed: true });
    assert.equal(await readReportFile(b,roomId,reportId),null);
    await denied(readCircleReports(b,roomId,day));
    assert.equal((await readCircleReports(a,roomId,day)).reports[0].comments.length,0);
    assert.equal((await readCircleReports(a,roomId,day)).reports[0].reactions.length,0);
    await denied(readCircles(b, roomId));
    await denied(enter(b, pending, "Север"), "circle_invalid");
    await enter(b,await issue(roomId),"Север");
    assert.equal(await readReportFile(b,roomId,reportId),null);
    await act(b,{ action:"leave",roomId,confirmed:true });
    await changeReport(a,{...thread,action:"withdraw",confirmed:true});
    assert.equal(await readReportFile(a,roomId,reportId),null);
    await denied(act(b, study));
    assert.equal((await readCircles(a, roomId)).room!.activities.length, 0);
    await act(third, { action: "leave", roomId, confirmed: true });
    await denied(readCircles(third, roomId));
    for (const [index, user] of users.slice(4,11).entries()) {
      await enter(user, await issue(roomId), "Гость" + index);
    }
    await denied(issue(roomId), "circle_full");
    await act(a, { action: "close", roomId, confirmed: true });
    await denied(readCircles(users[4], roomId));
    assert.equal((await readCircles(a)).rooms.length, 1);
    const create = { action: "create", title: "Ещё", nickname: "Луч", consent: true } as const;
    for (let i = 1; i < 8; i++) await act(a, create);
    await denied(act(a, create), "circle_limit");
    await fixtures.query(readFileSync(join(migrations,"down","020_circle_reports.sql"),"utf8"));
    assert.equal((await readCircles(a,second.id)).room!.activities.length,24);
    await fixtures.query(readFileSync(join(migrations,"020_circle_reports.sql"),"utf8"));
    await fixtures.query(`grant select on circle_reports,circle_comments,circle_reactions,circle_daily_steps to ${role}`);
    assert.deepEqual((await readCircleReports(a,second.id,day)).days,[]);
  } finally {
    await closePool();
    process.env.DATABASE_URL = adminUrl;
    await fixtures.end();
    if (created) await admin.query(`drop database ${name}`);
    if (granted) await admin.query(`drop role ${role}`);
    await admin.end();
  }
});
