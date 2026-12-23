import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import type { ReportBook } from "@nevidimka/db";
import { bounds, comparison, validDay, weekStart } from "../src/app/circles/period.js";
import { command, publication } from "../src/app/api/circles/reports/input.js";
import { teamInsights } from "../src/app/api/circles/reports/insights.js";
import { reportUpload } from "../src/app/api/circles/reports/media.js";

const roomId = randomUUID();
const reportId = randomUUID();
const day = "2024-03-03";
const book: ReportBook = {
  today:day,since:"2024-01-01",tasks:[],
  days:[
    {day:"2024-02-03",memberId:"a",posted:true,steps:1},
    {day:"2024-02-29",memberId:"a",posted:false,steps:4},
    {day:"2024-03-01",memberId:"a",posted:true,steps:2},
    {day:"2024-03-01",memberId:"b",posted:false,steps:3},
    {day,memberId:"b",posted:true,steps:0},
  ],
  reports:[{id:reportId,memberId:"a",result:"Личный текст",note:"Секрет",mime:null,comments:[],reactions:[]}],
};

test("календарь UTC и предыдущий сопоставимый период, включая високосный год", () => {
  assert.ok(validDay("2024-02-29"));
  assert.equal(validDay("2023-02-29"),false);
  assert.equal(validDay("2024-02-01T01:00:00"),false);
  assert.equal(weekStart("2026-01-01"),"2025-12-29");
  assert.deepEqual(bounds(day,"month",day), {
    start:"2024-03-01",end:day,previousStart:"2024-02-01",previousEnd:"2024-02-03",
  });
  assert.deepEqual(bounds(day,"week",day), {
    start:"2024-02-26",end:day,previousStart:"2024-02-19",previousEnd:"2024-02-25",
  });
  assert.equal(bounds("2024-03-29","month","2024-03-30").previousEnd,"2024-02-29");
  const team = comparison(book.days,day,"month",day);
  assert.deepEqual(team.current,{ days:2,people:2,reports:2,steps:5 });
  assert.deepEqual(team.previous,{ days:1,people:1,reports:1,steps:1 });
  assert.equal(comparison(book.days,day,"week",day,"a").current.steps,6);
});

test("публикация требует отдельного согласия, идентификаторы и реакции ограничены", () => {
  const form = new FormData();
  form.set("roomId",roomId); form.set("day",day); form.set("result","  Готово ");
  form.set("audience",randomUUID());
  assert.equal(publication(form),null);
  form.set("consent","true");
  assert.equal(publication(form)?.result,"Готово");
  form.append("result","Ещё"); assert.equal(publication(form),null);
  form.set("result","a".repeat(1001)); assert.equal(publication(form),null);
  const action = { action:"react",roomId,reportId,kind:"clap" };
  assert.deepEqual(command(action),action);
  assert.equal(command({...action,kind:"other"}),null);
  assert.equal(command({...action,userId:randomUUID()}),null);
  assert.equal(command({action:"withdraw",roomId,reportId}),null);
  assert.equal(command({action:"comment",roomId,reportId,message:"\0"}),null);
  assert.equal(command({action:"analyze",roomId,day,period:"month",consent:false}),null);
  assert.equal(command({action:"analyze",roomId,day,period:"year",consent:true}),null);
});

test("AI видит только сводные числа, лог не сохраняет данные и ответ команды", async () => {
  const insights = { achievement:"5 шагов",difficulty:"Короткий период",nextWeek:"Ещё одна встреча" };
  let logged = false;
  const result = await teamInsights("user",book,day,"month",{
    callRole: async params => {
      assert.deepEqual(params.input,comparison(book.days,day,"month",day));
      assert.ok(!JSON.stringify(params.input).includes("memberId"));
      assert.ok(!JSON.stringify(params.input).includes("Секрет"));
      return {raw:JSON.stringify(insights),tokensIn:1,tokensOut:2,costUsd:0};
    },
    logAiCall: async record => {
      assert.deepEqual(record.input,{feature:"circle-reports",period:"month"});
      assert.deepEqual(record.output,{valid:true}); logged=true;
    },
  });
  assert.deepEqual(result,insights); assert.ok(logged);
  await assert.rejects(teamInsights("user",book,day,"week",{
    callRole: async()=>({raw:"{}",tokensIn:1,tokensOut:2,costUsd:0}),
    logAiCall:async record=>{assert.deepEqual(record.output,{valid:false});},
  }), /Invalid analysis/);
});

test("вложения проверяются, фото без EXIF и видео без тегов местоположения", async () => {
  assert.equal(await reportUpload(new File(["fake"],"a.jpg",{type:"image/jpeg"})),null);
  assert.equal(await reportUpload(new File(["fake"],"a.mp4",{type:"video/mp4"})),null);
  const bytes = await sharp({create:{width:80,height:60,channels:3,background:"blue"}}).withMetadata().jpeg().toBuffer();
  const photo = await reportUpload(new File([new Uint8Array(bytes)],"a.jpg",{type:"image/jpeg"}));
  assert.equal(photo?.mime,"image/jpeg");
  assert.equal((await sharp(photo!.bytes).metadata()).exif,undefined);
  const source = execFileSync("ffmpeg",["-v","error","-f","lavfi","-i","color=size=128x128:duration=1",
    "-c:v","libx264","-metadata","location=+55.7558+037.6173/","-metadata","title=PrivateTitle",
    "-movflags","frag_keyframe+empty_moov","-f","mp4","pipe:1"],{windowsHide:true});
  assert.ok(source.includes("PrivateTitle"));
  const video = await reportUpload(new File([new Uint8Array(source)],"a.mp4",{type:"video/mp4"}));
  assert.equal(video?.mime,"video/mp4");
  assert.ok(!video!.bytes.includes("PrivateTitle") && !video!.bytes.includes("+55.7558"));
  const decoded = execFileSync("ffmpeg",["-v","error","-i","pipe:0","-frames:v","1","-f","rawvideo","pipe:1"],
    {input:video!.bytes,windowsHide:true});
  assert.ok(decoded.length>0);
});
