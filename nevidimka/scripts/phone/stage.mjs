// Prepare a fresh, private runtime without copying the voice database or .env.
import { copyFileSync, cpSync, existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { build } from 'esbuild';

const source=resolve(import.meta.dirname,'../..');
const voice=resolve(process.argv[2]), dest=resolve(process.argv[3]);
const app=join(dest,'app');
if(existsSync(dest))throw Error('Use a new test directory');
const web=join(source,'apps/web/.next/standalone');
for(const file of ['server.js','.next/BUILD_ID','.next/static','public']){
  if(!existsSync(join(web,'apps/web',file)))throw Error('Build the Mini App first');
}
mkdirSync(app,{recursive:true});
for(const file of ['runtime.json','ngrok.exe'])copyFileSync(join(voice,file),join(dest,file));
symlinkSync(join(voice,'pgsql'),join(dest,'pgsql'),'junction');
symlinkSync(join(source,'node_modules'),join(dest,'node_modules'),'junction');
cpSync(web,join(app,'web'),{recursive:true,filter:path=>!/(^|[\\/])\.env(?:\.|$)/i.test(path)});
cpSync(join(source,'packages/db/migrations'),join(app,'migrations'),{recursive:true});
for(const name of ['run.mjs','database.mjs'])copyFileSync(join(source,'scripts/voice',name),join(app,name));
copyFileSync(join(import.meta.dirname,'gateway.mjs'),join(app,'gateway.mjs'));
await build({entryPoints:[join(source,'apps/web/src/lib/telegramAuth.ts')],bundle:true,platform:'node',
  outfile:join(app,'telegram.cjs'),format:'cjs'});
writeFileSync(join(app,'north-test.marker'),'Isolated Telegram phone test\n',{flag:'wx'});
