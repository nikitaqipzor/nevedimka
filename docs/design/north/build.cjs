// Bundle the full mobile demo, its original North layout, and a new scene renderer.
const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const [base,target]=process.argv.slice(2);
if(!target||path.resolve(base)===path.resolve(target))throw Error('Укажите входной и выходной HTML');
const css=read('../trio/styles.css')+'\n'+read('north.css');
const renderer=read('../../../nevidimka/apps/web/src/lib/northScene.js').replace('export function createNorthScene', 'function createNorthScene');
const app=fs.readFileSync(base,'utf8')
 .replace('</head>',()=>'<style>'+css+'</style></head>')
 .replace('<body>','<body class="north" data-mode="STYLEKEY">')
 .replace('</body>',()=>'<script>'+[renderer,read('scenes.js'),read('../trio/layout.js'),read('motion.js')].join('\n;\n')+'</script></body>');
fs.writeFileSync(target,read('compare.html').replace('/*app*/',()=>JSON.stringify(app).replaceAll('<','\\u003c')));
