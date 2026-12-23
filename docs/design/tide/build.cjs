const fs=require('node:fs'),path=require('node:path');
const file=f=>path.join(__dirname,f),read=f=>fs.readFileSync(file(f),'utf8');
const [media,output]=process.argv.slice(2);
if(!media||!output?.endsWith('.html'))throw Error('Укажите папку видео и выходной HTML');
const data=f=>fs.readFileSync(path.join(media,f)).toString('base64');
require('node:child_process').execFileSync(process.execPath,[file('../one-day/whole.cjs'),output]);
const base=fs.readFileSync(output,'utf8');
const fonts=base.match(/@font-face\{[^}]*\}/g).join('');
const html=base.replace(/<style>[^]*?<\/style>/,()=>'<style>'+fonts+read('../editions/base.css')+read('tide.css')+'</style>')
 .replace(read('../one-day/landscape.js'),'')
 .replace('Один день ·','Прилив ·')
 .replace('<body>',()=>'<body><div class="bay"><video muted playsinline loop preload="auto" poster="data:image/jpeg;base64,'+data('poster.jpg')+'" src="data:video/mp4;base64,'+data('bay.mp4')+'"></video><div class="flock"></div></div>')
 .replace('</body>',()=>'<script>'+read('tide.js')+'</script></body>');
fs.writeFileSync(output,html);
