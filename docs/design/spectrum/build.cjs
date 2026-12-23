const fs=require('node:fs'),path=require('node:path');
const file=f=>path.join(__dirname,f),read=f=>fs.readFileSync(file(f),'utf8');
const output=process.argv[2];
if(!output?.endsWith('.html'))throw Error('Укажите выходной HTML');
require('node:child_process').execFileSync(process.execPath,[file('../one-day/whole.cjs'),output]);
const base=fs.readFileSync(output,'utf8');
const data=f=>fs.readFileSync(file('assets/'+f)).toString('base64');
const fonts=base.match(/@font-face\{[^}]*\}/g).join('')+
 [['Manrope','manrope','200 800'],['Golos Text','golos-text','400 900']].map(([family,slug,weights])=>
 ['latin','cyrillic'].map((lang,i)=>'@font-face{font-family:"'+family+'";font-weight:'+weights+';src:url(data:font/woff2;base64,'+data(slug+'-'+lang+'-wght-normal.woff2')+');'+(i?'unicode-range:U+0400-04FF;':'')+'}').join('')).join('');
const duo='data:image/webp;base64,'+data('duo.webp');
const oldPhoto=name=>'data:image/jpeg;base64,'+fs.readFileSync(file('../week/assets/'+name+'.jpg')).toString('base64');
const html=base.replace(/<style>[^]*?<\/style>/,()=>'<style>'+fonts+read('../editions/base.css')+read('app.css')+'</style>')
 .replace(read('../one-day/landscape.js'),'')
 .replaceAll(oldPhoto('river'),duo+'#music')
 .replaceAll(oldPhoto('roofs'),duo+'#run')
 .replaceAll('Вечер у реки','На повторе')
 .replace('Город в вечернем свете','Наушники в красном свете')
 .replace('Город затихает. Пора и мне закончить дела на сегодня.','Вышел на десять минут. Вернулся через пять километров.')
 .replace('Вернулся домой пешком. За полчаса у воды придумал, как освободить вечера в будни.','Впервые за год послушал альбом целиком. Теперь любимая песня — последняя.')
 .replace('Один день ·','Спектр ·')
 .replace("const reports=new WeakMap();","window.entryForToday=entry;const reports=new WeakMap();")
 .replace("Фокус · 2 часа 15 минут","Фокус · 4 часа 35 минут")
 .replace("const [,name,desc]=tools[key];sheet(name,desc);","const [,name,desc]=tools[key];sheet(name,desc);if(key==='stats')window.showStats(info);")
 .replace('</body>',()=>'<script>'+read('light.js')+'\n'+read('app.js')+'</script></body>');
fs.writeFileSync(output,html);
if(process.argv[3]){
 const sheet=read('system.html').replace('/*FONTS*/',()=>fonts)
  .replace('/*LIGHT*/',()=>read('light.js'))
  .replaceAll(/src="(today|path|journal|focus)\.png"/g,(_,name)=>'src="data:image/png;base64,'+fs.readFileSync(path.join(path.dirname(output),'Spectrum-'+name+'.png')).toString('base64')+'"');
 fs.writeFileSync(process.argv[3],sheet);
}
