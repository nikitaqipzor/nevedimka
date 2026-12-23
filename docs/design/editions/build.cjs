const fs=require('node:fs'),path=require('node:path');
const file=f=>path.join(__dirname,f),read=f=>fs.readFileSync(file(f),'utf8');
const out=process.argv[2];
if(!out)throw Error('Укажите папку для просмотра');
fs.mkdirSync(out,{recursive:true});
const baseFile=path.join(out,'Nevidimka-Editions.html');
require('node:child_process').execFileSync(process.execPath,[file('../one-day/whole.cjs'),baseFile]);
const base=fs.readFileSync(baseFile,'utf8');
const fonts=base.match(/@font-face\{[^}]*\}/g).join('')+
 [['Unbounded','week/assets/unbounded'],['Caveat','focus-lab/assets/caveat']].map(([family,name])=>
 ['latin','cyrillic'].map((lang,i)=>{
 const data=fs.readFileSync(file('../'+name+'-'+lang+'.woff2')).toString('base64');
 return '@font-face{font-family:'+family+';font-weight:100 900;src:url(data:font/woff2;base64,'+data+');'+(i?'unicode-range:U+0400-04ff;':'')+'}';
 }).join('')).join('');
const app=base.replace(/<style>[^]*?<\/style>/,()=>'<style>'+fonts+read('base.css')+read('editions.css')+'</style>')
 .replace(read('../one-day/landscape.js'),'')
 .replace('const reports=new WeakMap();','window.addJournalEntry=entry;const reports=new WeakMap();')
 .replace('<body>','<body class="EDITION">')
 .replace('Один день ·','EDITION_NAME ·')
 .replace('</body>',()=>'<script>'+read('art.js')+'\n'+read('app.js')+'</script></body>');
const variants={side:'Сторона А',flora:'Гербарий',mail:'Авиапочта'};
for(const [key,name] of Object.entries(variants)){
 fs.writeFileSync(path.join(out,'Nevidimka-'+key+'.html'),app.replace('EDITION_NAME',name).replace('EDITION',key));
}
fs.writeFileSync(baseFile,read('compare.html').replace('/*SOURCE*/',()=>JSON.stringify(app).replaceAll('<','\\u003c')));
