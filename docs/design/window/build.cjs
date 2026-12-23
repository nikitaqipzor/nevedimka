const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const local = file => path.join(__dirname, file);
const read = file => fs.readFileSync(local(file), 'utf8');
const output = process.argv[2];
if (!output || !output.endsWith('.html')) throw Error('Укажите выходной HTML');
execFileSync(process.execPath, [local('../one-day/whole.cjs'), output]);
const base = fs.readFileSync(output,'utf8');
const handwriting = ['latin','cyrillic'].map((alphabet,i) => {
  const data = fs.readFileSync(local('../focus-lab/assets/caveat-'+alphabet+'.woff2')).toString('base64');
  return '@font-face{font-family:Caveat;src:url(data:font/woff2;base64,'+data+');font-weight:400 700;'+(i?'unicode-range:U+0400-04FF':'')+'}';
}).join('');
const fonts = base.match(/@font-face\{[^}]*\}/g).join('');
const html = base.replace(/<style>[^]*?<\/style>/,()=>'<style>'+fonts+handwriting+read('window.css')+'</style>')
  .replace('Один день · Невидимка','Окно напротив · Невидимка')
  .replace(read('../one-day/landscape.js'),'')
  .replace('const reports=new WeakMap();','window.addJournalEntry=entry;const reports=new WeakMap();')
  .replace('</body>',()=>'<script>'+read('prints.js')+'\n'+read('window.js')+'</script></body>');
fs.writeFileSync(output,html);
