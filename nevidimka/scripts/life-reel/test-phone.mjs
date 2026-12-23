import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFile, mkdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { draft, attachment, edit } from "./phone-session.mjs";
import { media } from "./phone-media.mjs";
import { conversation } from "./phone-conversation.mjs";

test("only active drafts accept uploads, resume, stale buttons, cancel",async ()=>{
  let copy = {};
  const messages=[];
  const io = {
    async save(s){copy=structuredClone(s);},
    async say(text){messages.push(text);},
    async job(){return {async clip(){}};},
  };
  const send=(update,msg)=>conversation(copy,{update,...msg},io);
  await send(1,message("video"));
  assert.equal(messages.length,0);
  await send(2,{message:{text:"/start reel"}});
  const id=copy.current.id;
  await send(3,message("video"));
  await send(3,message("video","duplicate"));
  await send(4,{message:{text:"/reel"}});
  assert.equal(copy.current.id,id);
  assert.equal(copy.current.clips.length,1);
  await send(5,{message:{text:"/newreel"}});
  assert.notEqual(copy.current.id,id);
  await send(6,{callback:"reel:"+id+":build"});
  assert.match(messages.at(-1),/изменился/);
  await send(7,{message:{text:"/cancel"}});
  await send(8,message("voice"));
  assert.equal(copy.current,null);
});

function message(kind,id="1",size=200) {
  const item = { file_id:id, file_unique_id:id, file_size:size };
  if (kind==="video") item.mime_type="video/mp4";
  return {message:{[kind]:item}};
}
function scenario(processor = {}) {
  const log = [];
  const state = draft();
  const io = {
    async clip(){},
    async voice(){return {text:"День первый."};},
    async prepare({text}) {
      if (text==="другой текст") throw Error("voice-mismatch");
      return { duration:15, repeats:true, scenes:5 };
    },
    async render(){ log.push("render"); },
    async deliver(){ log.push("video"); },
    async checkpoint(){},
    async say(text,buttons){ log.push({text,buttons}); },
    ...processor,
  };
  return { log, state, send:event => edit(state,event,io) };
}

test("duplicates, invalid edits, current review, repeated taps, replay", async () => {
  const { log,state,send } = scenario();
  await send(message("video"));
  await send(message("video"));
  assert.equal(state.clips.length,1);
  await send(message("voice","2"));
  const review = log.at(-1);
  assert.match(review.text,/повторятся/);
  const build = review.buttons[0][0].callback_data;
  await send({message:{text:"другой текст"}});
  assert.equal(state.voice.text,"День первый.");
  await send({callback:review.buttons[1][0].callback_data});
  assert.equal(state.music,false);
  const current = log.at(-1).buttons[0][0].callback_data;
  await send({callback:build});
  assert.equal(log.includes("render"),false);
  await send({callback:current});
  await send({callback:current});
  await send({message:{text:"/result"}});
  assert.deepEqual(log.filter(v => typeof v==="string"),["render","video","video"]);
});

test("voice first, broken replacement retains previous recording",async () => {
  const {log,state,send} = scenario({async voice(file){
    if(file.file === "bad") throw Error("no-speech");
    return {text:"Один.",take:"original"};
  }});
  await send(message("voice","a"));
  assert.equal(log.at(-1).buttons.length,0);
  await send(message("voice","bad"));
  assert.equal(state.voice.take,"original");
  await send(message("video"));
  assert.equal(log.at(-1).buttons.length,2);
});

test("bad types, missing sizes, 20 MB and total cap precede processing", async () => {
  assert.throws(()=>attachment(message("video","1",21*1024*1024).message),/limit/);
  assert.throws(()=>attachment({voice:{file_id:"0"}}),/limit/);
  assert.throws(()=>attachment({document:{file_id:"1",mime_type:"application/pdf"}}),/media/);
  const {state,send} = scenario();
  for (let i=0;i<8;i++) await send(message("video",String(i),20*1024*1024));
  assert.equal(state.clips.length,7);
});

test("delivery failure retains the verified result",async ()=>{
  const {log,state,send}=scenario({async deliver(){throw Error("delivery");}});
  await send(message("video"));
  await send(message("voice","2"));
  await send({callback:log.at(-1).buttons[0][0].callback_data});
  assert.equal(state.ready,true);
  assert.match(log.at(-1).text,/result/);
});

const fixtures=process.argv[2];
test("offline album and Ogg through Whisper, review, edit and FFmpeg", {skip:!fixtures},async ()=>{
  const folder=join(fixtures,"test-"+Date.now());
  await mkdir(folder);
  const processor=media(folder, (file,dest)=>copyFile(join(fixtures,file.file),dest));
  const log=[];
  let session={}, update=0;
  const send=event=>conversation(session,{...event,update:++update},{
    async job(){return {...processor,async deliver(){log.push("video");}};},
    async say(text,buttons){log.push({text,buttons});},
    async save(s){session=structuredClone(s);},
  });
  await send({message:{text:"/reel"}});
  const upload=async(kind,name,more=false)=>{
    const {size}=await stat(join(fixtures,name));
    await send({...message(kind,name,size),more});
  };
  await upload("video","one.mp4",true);
  await upload("video","two.mp4");
  await upload("voice","note.ogg");
  assert.ok(session.current.voice?.text,log.at(-1)?.text);
  const revised=session.current.voice.text.replace(/\.$/,"")+"!";
  await send({message:{text:revised}});
  assert.equal(session.current.voice.text,revised);
  await send({callback:log.at(-1).buttons[0][0].callback_data});
  assert.equal(log.at(-1),"video");
  assert.equal(session.current.ready,true);
  assert.ok((await stat(join(folder,"result.mp4"))).size>10000);
  console.log("Verified local output",folder);
});

