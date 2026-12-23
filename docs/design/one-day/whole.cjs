// Build an offline mobile preview from the original three stages.
const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.resolve(__dirname,f),'utf8');
const target=process.argv[2];
if(!target)throw Error('Укажите выходной HTML');
function inline(file){
 const uri=path.resolve(__dirname,file);
 const mime=file.endsWith('woff2')?'font/woff2':'image/jpeg';
 return 'data:'+mime+';base64,'+fs.readFileSync(uri).toString('base64');
}
const css=(read('day.css')+read('whole.css')).replace(/url\('([^']+)'\)/g,(_,u)=>'url('+inline(u)+')');
const header='<header><div class="brand"><i></i>Невидимка</div><button id="coach" data-help="coach"><i data-icon="MessageCircle"></i>Наставник</button></header>';
const result=read('index.html')
 .replace(/<header>[^]*?<\/header>/,header)
 .replace(/<footer>[^]*?<\/footer>/,()=>read('whole.html'))
 .replace('</body>','<dialog id="info"></dialog><script src="whole.js"></script></body>')
 .replace('<link rel="stylesheet" href="day.css">',()=>'<style>'+css+'</style>')
 .replace(/src="([^"]+\.jpg)"/g,(_,uri)=>'src="'+inline(uri)+'"')
 .replace(/<script src="(.+?)"><\/script>/g,(_,src)=>'<script>'+read(src)+'</script>');
fs.writeFileSync(target,result);
