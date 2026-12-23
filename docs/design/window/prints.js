// Small edition of city prints. One set of ink shapes, assembled differently on each page.
const prints = (() => {
 const ink='#192337',blue='#41567b',stone='#9dabc1',paper='#fff5dc',fire='#ff5929',gold='#ffb64b';
 const svg=(width,height,inside)=>'<svg viewBox="0 0 '+width+' '+height+'" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">'+inside+'</svg>';
 const rect=(x,y,w,h,c=ink)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'"/>';
 const disc=(x,y,r,c=fire)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
 const cut=(d,c=ink)=>'<path fill="'+c+'" d="'+d+'"/>';
 const line=(d,c=ink,w=1)=>'<path fill="none" stroke="'+c+'" stroke-width="'+w+'" d="'+d+'"/>';
 const at=(x,y,s,inside,a=0)=>'<g transform="translate('+x+' '+y+') rotate('+a+') scale('+s+')">'+inside+'</g>';
 const row=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
 const swift=cut('M0 0Q12 1 17 9L22 9L43 1Q33 8 28 14L22 16L13 23L16 17L9 18L14 14Q12 8 0 0Z');
 const cat=cut('M2 35Q-2 23 10 14L8 9L9 0L14 5L19 5L24 1L23 11Q23 14 20 15Q28 25 25 35Z')+
  disc(13,9,.85,paper)+disc(19,9,.85,paper)+line('M6 10l6 1m-6 2 6-1m9-1 6-1m-6 2 6 1',ink,.55);
 const plant=cut('M3 22h16l-2 11H6ZM10 23Q-3 19 0 11Q9 13 10 23M11 24Q0 9 7 2Q14 9 11 24M12 24Q11 4 21 0Q23 8 12 24M12 23Q16 11 24 13Q21 20 12 23');
 function roofs(c,pattern){
   let x=-5;
   return pattern.map(([w,y,h],i)=>{
     const body=rect(x,y,w,240-y,c)+cut('M'+x+' '+y+'l'+(w*.14)+' -'+h+'h'+w*.66+'l'+w*.2+' '+h+'z',c)+
     rect(x+w*.63,y-h-8,4,h+10,c)+rect(x+w*.63-1,y-h-8,6,2,c)+
     row(Math.floor(w/8),j=>row(4,k=>rect(x+3+j*8,y+5+12*k,3,5,(i+k+j)%9===1?gold:paper)))+
     (i%3?'':line('M'+(x+5)+' '+y+'v-27m-6 4h13m-10 4h8',c,.85));
     x+=w;return body;
   }).join('');
 }
 const skyline=roofs(stone,[[49,144,10],[30,139,4],[22,123,3],[22,141,4],[23,137,5],[34,141,9],[34,128,2],[36,123,7],[46,116,10]])+
 cut('M112 143V122L116 120Q117 108 124 106L125 84L126 106Q133 108 134 120L138 122V143',blue)+
 rect(124,98,2,10,blue)+disc(125,99,2,blue)+row(4,i=>rect(116+i*5,123,2,8,paper))+
 roofs(blue,[[41,143,13],[45,158,6],[42,147,7],[45,139,4],[31,160,7],[56,136,8],[50,142,4]])+
 cut('M0 156L32 153L43 162L94 163L109 157L141 156L173 163L186 161L186 148L205 148L205 160L240 157L265 147L297 170V219H0Z')+
 rect(10,115,7,46)+rect(8,114,11,3)+rect(66,146,9,24)+rect(64,145,13,4)+
 line('M0 125Q27 143 67 137T139 142M0 131Q51 151 98 137M66 149V114m-11 7h26m-22-4v9m6-9v10m6-10v10m6-10v10',ink,1.3);
 const room=rect(-5,-6,91,108)+rect(0,0,80,96,fire)+rect(3,4,74,90,gold)+
 cut('M0 0H77V14L39 9L0 16Z',fire)+cut('M0 0Q23 10 10 58L15 96H0ZM80 0H63L68 21L61 96H80Z',fire)+
 line('M52 0V29',ink,1.5)+cut('M39 38Q41 29 50 28L50 25H54V28Q64 29 66 38Z')+
 disc(52,40,3,paper)+cut('M39 39H66L80 89H12Z','#ffda78')+
 rect(0,20,80,4)+rect(27,0,4,96)+rect(0,91,80,6)+at(9,59,.98,plant)+
 at(44,55,1.06,cat)+rect(-7,95,95,6,paper)+rect(-7,101,95,2)+
 '<g class="tail">'+line('M49 90C25 89 42 116 27 110Q21 107 24 103',ink,4.2)+'</g>';
 const house=cut('M258 36L390 1V215H258Z')+cut('M248 34L390 0V12L252 45Z')+
 line('M255 44L392 11M259 49L390 18',paper,1.5)+
 cut('M273 29V10L292 5V26Z')+line('M271 9L295 3',ink,3)+
 line('M262 51V115L270 127V216M266 50V114L274 126V216',stone,1.4)+
 line('M261 92h7M268 153h8M268 189h8',paper,2)+
 row(11,i=>line('M'+(280+i*10)+' '+(51-i*2.3)+'l8 -2',blue,1.2))+
 row(5,i=>line('M'+(304+i*10)+' '+(46-i*2.3)+'l4 -1',stone,.9))+
 at(287,60,1,room)+rect(381,56,12,94,blue)+rect(379,151,14,6,paper)+
 line('M258 190L390 183M258 193L390 186',stone,1)+
 rect(287,204,80,20,blue)+rect(318,203,4,12)+row(9,i=>line('M'+(288+i*10)+' 201l8 -1',blue,1.3));
 const sky='<g class="dusk">'+row(31,i=>disc(i*193%382,5+i*31%108,i%3?.65:1,paper))+
 disc(219,82,22,paper)+disc(229,74,19,'#2a3959')+'</g>'+
 '<g class="sun">'+disc(208,93,34)+'</g>'+
 line('M0 82Q118 149 257 26M0 96Q113 154 276 13',ink,.85)+
 at(184,93,.77,swift,-16)+at(218,101,.43,swift,8)+
 at(227,18,.55,swift,-18);
 const home=svg(390,214,rect(0,0,390,214,paper)+sky+skyline+house+
 line('M186 190Q246 198 279 140l-12 6m12-6-1 14',paper,1.45));
 const street=svg(390,174,rect(0,0,390,174,paper)+disc(310,55,39)+at(22,12,.63,swift,-10)+at(62,29,.38,swift,4)+
 at(65,14,.62,skyline)+rect(0,105,390,69,stone)+
 cut('M0 103L136 116L215 110L390 100V174H0Z',blue)+
 row(19,i=>line('M'+i*23+' '+(125+((i*13)%45))+'h'+(9+i%7*4),stone,1.4))+
 cut('M0 25L10 25L10 12H17V26L38 29L39 108L0 116ZM38 41L59 45L67 55V110H38ZM67 67L92 70V109H67ZM390 61L367 58L347 69V110H390Z')+
 row(4,i=>row(5,j=>rect(3+8*i,35+j*16,4,8,(i+j)%3?stone:gold)))+
 row(3,i=>row(4,j=>rect(42+8*i,55+j*13,4,6,paper)))+
 cut('M0 100Q178 46 390 95V123H343C326 92 258 92 246 123H218C205 81 133 81 114 123H89C85 97 27 99 20 122H0Z')+
 line('M0 97Q180 39 390 89',ink,2)+
 row(44,i=>rect(9*i,95-112*i/44+104*(i/44)**2,1.3,9))+
 at(268,37,.6,swift,12)+at(245,43,.36,swift,0)+
 '<g class="tram">'+rect(137,47,64,22,fire)+rect(141,45,54,2)+row(7,i=>rect(141+i*8,51,6,9,paper))+
 line('M147 46l11-10-11-7-12 7 12 10M0 26Q178 33 390 24',ink,1.4)+rect(137,69,64,3)+'</g>'+
 cut('M267 144h52l-11 8h-31Z')+line('M288 144v-40',ink,1.5)+cut('M291 106l19 35h-19ZM285 113v28h-15Z',paper));
 const sill=svg(158,90,disc(79,48,36)+at(98,50,.87,cat)+at(48,41,1.2,plant)+rect(34,79,114,4)+
 line('M122 79q17 0 20-14',ink,3)+at(13,12,.57,swift,5)+at(110,18,.54,swift,-20));
 return {home,street,sill,mark:svg(46,30,disc(32,12,11)+at(1,4,1,swift,-2))};
})();
