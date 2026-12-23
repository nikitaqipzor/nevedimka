// Usage: node build.cjs path/to/Nevidimka-Full.html path/to/Nevidimka-Trio.html
const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const [base,target]=process.argv.slice(2);
if(!base||!target||path.resolve(base)===path.resolve(target))throw Error('Укажите входной и выходной HTML');
const fonts=[
 ['Unbounded','week/assets/unbounded'],
 ['Caveat','focus-lab/assets/caveat'],
 ['Shantell','focus-lab/assets/shantell-sans']
].map(([family,file])=>['latin','cyrillic'].map(part=>{
 const buf=fs.readFileSync(path.join(__dirname,'..',file+'-'+part+'.woff2'));
 return '@font-face{font-family:'+family+';font-weight:100 900;src:url(data:font/woff2;base64,'+buf.toString('base64')+');'+(part==='latin'?'':'unicode-range:U+0400-04ff;')+'}';
}).join('')).join('');
const app=fs.readFileSync(base,'utf8').replace('</head>',()=>'<style>'+fonts+read('styles.css')+'</style></head>')
 .replace('<body>','<body class="STYLEKEY">')
 .replace('</body>',()=>'<script>'+read('illustrations.js')+'\n'+read('layout.js')+'</script></body>');
const root=read('compare.html').replace('/*app*/',()=>JSON.stringify(app).replaceAll('<','\\u003c'));
fs.writeFileSync(target,root);
