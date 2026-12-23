// Build a private preview from this checkout without affecting a running next dev.
import { cp, copyFile, mkdir, symlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const base = resolve(process.argv[2]);
const web = join(base, "apps/web");
const app = join(root, "apps/web");
await mkdir(base); // Never reuse a directory that may contain another application's .env.
await mkdir(web, {recursive: true});
for (const name of ["packages","node_modules","scripts"])
  await symlink(join(root,name),join(base,name),"junction");
for (const name of ["package.json", "package-lock.json", "tsconfig.base.json"])
  await copyFile(join(root,name),join(base,name));
for (const name of ["src","public","test","next-env.d.ts","package.json","tsconfig.json","postcss.config.mjs","tailwind.config.ts"])
  await cp(join(app,name),join(web,name),{recursive:true});
await writeFile(join(web,"next.config.mjs"),
  "import config from "+JSON.stringify(pathToFileURL(join(app,"next.config.mjs")).href)+";\n" +
  "export default {...config,output:undefined,experimental:{...config.experimental,middlewareClientMaxBodySize:151*1024*1024}};\n");
const result=spawnSync(process.execPath,[join(root,"node_modules/next/dist/bin/next"),"build"],{
  cwd:web, windowsHide:true, stdio:"inherit",
  env:{ ...process.env, NEXT_TELEMETRY_DISABLED:"1", REELS_LOCAL_ONLY:"1", REELS_PILOT_ORIGIN:"https://localhost" },
});
process.exitCode=result.status ?? 1;

