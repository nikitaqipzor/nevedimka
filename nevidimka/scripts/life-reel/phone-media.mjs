import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, writeFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const script = fileURLToPath(new URL("./phone.py", import.meta.url));
const allowed = /^(path|pathext|systemroot|windir|userprofile|localappdata|appdata|programfiles|programdata|temp|tmp|comspec|homedrive|homepath|number_of_processors|processor_architecture)$/i;

async function task(cwd, action, ...args) {
  const fallback = action === "render" ? "render" : "media";
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => allowed.test(name)));
  let stdout, failed = false;
  try {
    ({stdout} = await run("python",["-B","-X","utf8",script,action,...args],{
      cwd, env, windowsHide:true, timeout:action === "render" ? 480000 : 200000,
      maxBuffer:256*1024,
    }));
  } catch (failure) {
    stdout = failure.stdout;
    failed = true;
  }
  let result;
  try { result = JSON.parse(stdout); } catch { throw Error(fallback); }
  if (failed || result.error) throw Error(result.error || fallback);
  return result;
}

// No file names or paths from the message reach Python, FFmpeg or the shell.
export function media(folder, download) {
  async function receive(file,target) {
    try {
      await download(file,target);
      if ((await stat(target)).size !== file.size) throw Error("bad-length");
    } catch { throw Error("transfer"); }
  }
  return {
    async clip(file,index) {
      if (!Number.isInteger(index) || index<0 || index>23) throw Error("media");
      await receive(file,join(folder,String(index)));
      const result = await task(folder,"probe","--index",String(index),"--format",file.format);
      if (!file.format.endsWith("_pipe") && result.duration < .5) throw Error("media");
    },
    async voice(file) {
      // Keep the approved audio intact if a replacement cannot be recognized.
      const take = randomUUID().replaceAll("-","");
      const dir = join(folder,take);
      await mkdir(dir);
      await receive(file,join(dir,"voice"));
      const result = await task(dir,"transcribe","--format",file.format);
      return { ...result,take };
    },
    async prepare(plan) {
      await writeFile(join(folder,"phone.json"),JSON.stringify(plan));
      return task(folder,"prepare");
    },
    async render() { return task(folder,"render"); },
  };
}

