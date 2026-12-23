// Run after building the workspaces. The build never copies the app's .env files.
import { cpSync, mkdirSync, symlinkSync, existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from 'esbuild';

const source = resolve(import.meta.dirname, '../..');
const here = join(source, 'apps/web');
const dest = resolve(process.argv[2]);
const web = join(dest, 'apps/web');
if (existsSync(dest)) throw Error('Use a new build directory');
mkdirSync(web, { recursive: true });
for (const folder of ['packages','node_modules']) symlinkSync(join(source, folder), join(dest, folder), 'junction');
for (const name of ['package.json','tsconfig.base.json']) cpSync(join(source,name), join(dest,name));
for (const name of [
  'next-env.d.ts','package.json','tsconfig.json','next.config.mjs','tailwind.config.ts','postcss.config.mjs',
  'src/types','src/lib','src/components','src/middleware.ts','src/app/globals.css','src/app/ideas',
  'src/app/api/auth/miniapp','src/app/api/ideas','src/app/api/story/entries/media.ts',
]) cpSync(join(here,name), join(web,name), { recursive:true });
cpSync(join(import.meta.dirname,'layout.tsx'), join(web,'src/app/layout.tsx'));
const safe = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
  /^(systemroot|windir|comspec|path|pathext|home|temp|tmp|userprofile|appdata|localappdata|programfiles|systemdrive|number_of_processors)$/i.test(k)));
const buildResult = spawnSync(process.execPath,[join(source,'node_modules/next/dist/bin/next'),'build'],{
  cwd:web, stdio:'inherit', windowsHide:true, env:{...safe,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_VOICE_ONLY:'1'},
});
if(buildResult.status !== 0) throw Error('Build failed');
const release = join(dest,'release');
cpSync(join(web,'.next/standalone'),join(release,'web'),{recursive:true});
cpSync(join(web,'.next/static'),join(release,'web/.next/static'),{recursive:true});
cpSync(join(source,'packages/db/migrations'),join(release,'migrations'),{recursive:true});
await build({ entryPoints:[join(here,'src/lib/telegramAuth.ts')], bundle:true, platform:'node',
  outfile:join(release,'telegram.cjs'), format:'cjs' });
writeFileSync(join(release,'source.txt'), source);
for (const name of ['run.mjs','gateway.mjs','database.mjs']) cpSync(join(import.meta.dirname,name), join(release,name));
