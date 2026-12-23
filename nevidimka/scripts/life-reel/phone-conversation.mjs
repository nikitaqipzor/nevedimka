import { draft, edit, intro } from "./phone-session.mjs";

// Receives only the current participant's updates, in order. No network or identity handling.
export async function conversation(session, event, io) {
  const text = event.message?.text;
  if (!Number.isSafeInteger(event.update) || event.update <= (session.last ?? -1)) return;
  const finish = async () => {
    session.last = event.update;
    await io.save(session);
  };
  if (event.callback && !event.callback.startsWith("reel:")) return;
  if (text === "/cancel") {
    if (session.current) {
      session.current = null;
      await finish();
      await io.say("Монтаж отменён. /reel — начать новый ролик.");
    }
    return;
  }
  const open = ["/reel","/start reel","/newreel"].includes(text);
  if (open && (!session.current || text === "/newreel" || session.current.ready)) {
    const current = draft();
    current.id = current.version;
    current.created = Date.now();
    session.current = current;
    await finish();
    await io.say(intro + (io.notice ? "\n" + io.notice : ""));
    return;
  }
  if (!session.current) {
    if (event.callback || text === "/status" || text === "/result")
      await io.say("Активного черновика нет. Начни с /reel.");
    return;
  }
  if (text?.startsWith("/") && !open && !["/status","/result"].includes(text)) return;
  const adapter = await io.job(session.current);
  const input = open ? {...event, message:{text:"/status"}} : event;
  await edit(session.current,input,{
    ...adapter,
    say:io.say,
    // Persist the consumed confirmation before starting the render.
    checkpoint:finish,
  });
  await finish();
}

