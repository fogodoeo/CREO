// Shared vector artwork for the Ongdong2 mobile screens.
(function(){
'use strict';
const paths={
 instagram:'M8 3h8q5 0 5 5v8q0 5-5 5H8q-5 0-5-5V8q0-5 5-5zM16 12a4 4 0 11-8 0 4 4 0 018 0zm1-5v.01',
 collection:'M4 6.8h6.2v6.1H4zM14 6.8h6.1v6.1H14zM4 16h6.2v5.5H4zM14 16h6.1v5.5H14z',
 right:'M9 5l7 7-7 7',down:'M5 9l7 7 7-7',back:'M15 4l-8 8 8 8',up:'M5 15l7-7 7 7',swap:'M5 9l4-4 4 4M9 5v14m10-4-4 4-4-4m4 4V5',
 tick:'M4 12l5 5L20 6',x:'M5 5l14 14M5 19 19 5',plus:'M12 4v16M4 12h16',minus:'M4 12h16',refresh:'M21 5v6h-6M3 19v-6h6M5.2 7.2A8.5 8.5 0 0121 11M3 13a8.5 8.5 0 0015.8 3.8',
 help:'M22 12a10 10 0 11-20 0 10 10 0 0120 0M9.2 9a2.8 2.8 0 115.1 1.6c-.6.8-2.3 1.3-2.3 3M12 17v.12',
 info:'M22 12a10 10 0 11-20 0 10 10 0 0120 0M12 8v-.2M11 11h1v5h1',
 done:'M21.4 9a10 10 0 11-5-6M7 11.6l4 4 10-11',
 compare:'M10 4H4q-2 0-2 2v12q0 2 2 2h6V4zm4 0h6q2 0 2 2v12q0 2-2 2h-6V4z',
 expand:'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
 home:'M3 10l9-7 9 7v9q0 2-2 2h-5v-8h-4v8H5q-2 0-2-2Z',
 store:'M3.5 9L5 4h14l1.5 5M4 13v6q0 1 1 1h14q1 0 1-1v-6M9.5 20v-5h5v5M2 9h20v1a2.5 2.5 0 01-5 0 2.5 2.5 0 01-5 0 2.5 2.5 0 01-5 0 2.5 2.5 0 01-5 0z',
 account:'M3 8l9-5 9 5v2H3zM4 18h16M2 21h20M6 10v8m6-8v8m6-8v8',
 card:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2zM2 10h20M6 15h3',
 wallet:'M20 8V6a2 2 0 00-2-2H5a2.5 2.5 0 000 5h15q1 0 1 1v9q0 1-1 1H5a2.5 2.5 0 01-2.5-2.5v-11M21 12h-5a2.5 2.5 0 000 5h5M16.5 14.5h.1',
 note:'M6 3h9l5 5v12q0 1-1 1H6q-2 0-2-2V5q0-2 2-2zM14 3v6h6M8 13h8M8 17h6',
 list:'M6 3h12q2 0 2 2v14q0 2-2 2H6q-2 0-2-2V5q0-2 2-2M8 8h.1M11 8h5M8 12h.1M11 12h5M8 16h.1M11 16h5',
 receipt:'M5 3l2 1.5L9 3l3 1.5L15 3l2 1.5L19 3v18l-2-1.5-2 1.5-3-1.5L9 21l-2-1.5L5 21zM9 9h6m-6 5h6',
 photo:'M4 4h16q1 0 1 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 1-2zM3 17l5-5 4 4 4-5 5 6M15 8a1 1 0 11-2 0 1 1 0 012 0',
 person:'M16 7a4 4 0 11-8 0 4 4 0 018 0M4 21v-1.5C4 15.5 8 14 12 14s8 1.5 8 5.5V21Z',
 users:'M14 7.5a4 4 0 11-8 0 4 4 0 018 0M2 20v-1c0-3.3 4-5 8-5s8 1.7 8 5v1ZM17 4a3.8 3.8 0 010 7m2 4q3 1 3 4',
 search:'M18 10.5a7.5 7.5 0 11-15 0 7.5 7.5 0 0115 0M16 16l5 5',
 copy:'M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2zM5 16q-2 0-2-2V5q0-2 2-2h9q2 0 2 2',
 phone:'M7 3H4Q2 3 3 7c2 8 6 12 14 14 4 1 4-1 4-1v-4l-5-2-2 2q-4-2-6-6l2-2z',
 text:'M21.5 11c0 5-4 8.5-9.5 8.5a13 13 0 01-4-.7L3 21l1.6-4.5a7 7 0 01-2.1-5.4c0-4.6 4.2-8.1 9.5-8.1s9.5 3.4 9.5 8ZM8 11h.2m3.7 0h.2m3.7 0h.2',
 box:'M12 2 3 6.5v11L12 22l9-4.5v-11L12 2zM3.5 7l8.5 4.3L20.5 7M12 11v10M8 4l9 4.5v4',
 truck:'M2 6h13v11H9m-5 0H2V6zm13 3h4l3 4v4h-2m-5 0h1M9 17.5a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zm11 0a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0',
 pin:'M19.5 10c0 5-7.5 12-7.5 12S4.5 15 4.5 10a7.5 7.5 0 1115 0ZM14.5 10a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0Z',
 clock:'M22 12a10 10 0 11-20 0 10 10 0 0120 0ZM12 6v6l4 2',
 cal:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM7 3v4m10-4v4M3 10h18M8 14h.1M12 14h.1M16 14h.1M8 17h.1M12 17h.1',
 mic:'M15.5 6a3.5 3.5 0 00-7 0v5a3.5 3.5 0 007 0zM5 10v1a7 7 0 0014 0v-1m-7 8v3m-3 0h6',
 screen:'M4 4h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V6q0-2 2-2zM9 21h6m-3-3v3M10 8l5 3-5 3z',
 stage:'M12 5v14M8 8a5 5 0 000 8m8-8a5 5 0 010 8M5 5a10 10 0 000 14m14-14a10 10 0 010 14',
 chart:'M4 20V9q0-1 1-1h2q1 0 1 1v11M10 20V4q0-1 1-1h2q1 0 1 1v16m2 0v-7q0-1 1-1h2q1 0 1 1v7M3 20h18',
 link:'M9 15l6-6m-5-2 1.5-1.5a5.7 5.7 0 118 8L17 16m-3 1-1.5 1.5a5.7 5.7 0 11-8-8L7 8',
 print:'M6 8V3h12v5M6 17H4q-2 0-2-2v-5q0-2 2-2h16q2 0 2 2v5q0 2-2 2h-2M6 14h12v7H6zM18 11h.1',
 download:'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
 edit:'M17 3a2.8 2.8 0 014 4L9 19l-6 2 2-6L17 3Zm-2 2 4 4',
 moon:'M20.5 14a9.3 9.3 0 01-13-11A9.5 9.5 0 1021 14Z',
 sun:'M17 12a5 5 0 11-10 0 5 5 0 0110 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
 more:'M5 11a1 1 0 110 2 1 1 0 010-2zm7 0a1 1 0 110 2 1 1 0 010-2zm7 0a1 1 0 110 2 1 1 0 010-2z',
 folder:'M4 5h6l2 3h8q2 0 2 2v8q0 2-2 2H4q-2 0-2-2V7q0-2 2-2zM3 10h18',
 alert:'M11 4a1.15 1.15 0 012 0l9 16H2ZM12 10v4m0 3v.1',
 bars:'M4 6h16M4 12h16M4 18h16',
 filter:'M3 7h6m4 0h8M3 17h11m4 0h3M13 7a2 2 0 11-4 0 2 2 0 014 0ZM18 17a2 2 0 11-4 0 2 2 0 014 0Z',
 live:'M9 6q0-2 2-1l9 6q2 1 0 2l-9 6q-2 1-2-1Z',
 tag:'M3 4l9-.5 9 9-8 8-10-10zM9 8a1 1 0 11-2 0 1 1 0 012 0Z'
};
const ic=(k,size=20,weight=1.8)=>`<svg aria-hidden="true" data-glyph="${Object.hasOwn(paths,k)?k:'info'}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${weight}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]||paths.info}"/></svg>`;

// Transaction illustrations use local paths. Gradients follow one upper-left light.
// Local, scalable onboarding objects. A solid side, a lit face and a separate moving
// detail keep text independent from the illustration. Emit only the gradients in use.
function guideSymbol(kind,slot='lead'){
 const stem='og-'+slot+'-'+kind,paint=new Map();
 const colors={
   milk:['#ffffff','#f9fcff','#d7e4fc'],edge:['#dee8ff','#b4c8ee','#8ca5dd'],
   glass:['#b4ebff','#78afff','#527aef'],ocean:['#8ec6ff','#5288ff','#3156d8'],
   blue:['#639cff','#3261e1','#263aa8'],ink:['#4866b4','#193171','#0b1f51'],
   red:['#ffac91','#ff576a','#db2148'],berry:['#fa5572','#d53052','#941541'],
   custard:['#fff9df','#ffeabc','#ffc766'],gold:['#fff29f','#ffcd46','#fc9019'],
   ochre:['#ffbc48','#f77626','#da5125'],mint:['#92f5d5','#35d6b0','#009779'],
   deep:['#37c698','#05997f','#066c6d'],lav:['#e9deff','#a794ff','#654adb'],
   coral:['#ffb4a4','#ff4e57','#ec2640'],rim:['#ff735d','#ed3245','#b51437'],
   lacquer:['#5f6379','#282b39','#181924'],tab:['#ff826d','#fa3549','#c50934']
 };
 const use=(k,orb=false)=>{
   const id=stem+'-'+k+(orb?'-ball':'');
   if(!paint.has(id)){
     const tag=orb?'radialGradient':'linearGradient';
     const axis=orb?'cx=".31" cy=".18" r=".82"':'x1=".14" y1="0" x2=".77" y2="1"';
     paint.set(id,`<${tag} id="${id}" ${axis}>${colors[k].map((c,i)=>`<stop offset="${i*.5}" stop-color="${c}"/>`).join('')}</${tag}>`);
   }
   return 'url(#'+id+')';
 };
 const box=(x,y,w,h,r,k,side,depth=5)=>`${side?`<rect x="${x+1}" y="${y+depth}" width="${w}" height="${h}" rx="${r}" fill="${use(side)}"/>`:''}<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${use(k)}"/>`;
 const ball=(x,y,r,k)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${use(k,true)}"/>`;
 const shine=(d,w=2.2,o=.72)=>`<path d="${d}" opacity="${o}" stroke="white" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
 const mark=(x,y,r)=>`<g transform="translate(${x} ${y}) scale(${r/28})">
   <ellipse cx="1" cy="4" rx="28" ry="28" fill="${use('deep')}"/>${ball(0,0,28,'mint')}
   <path d="M-12 0l8 8 16-17" fill="none" stroke="#04876e" stroke-width="7" opacity=".4" transform="translate(0 2)"/>
   <path d="M-12 0l8 8 16-17" fill="none" stroke="white" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
   ${shine('M-21 -10Q-15 -22 -3 -23',2,.65)}</g>`;
 const coin=`<g><ellipse cx="1.5" cy="3" rx="23" ry="24" fill="${use('ochre')}"/>${ball(0,0,23,'gold')}
  <circle r="18.5" fill="none" stroke="${use('custard')}" stroke-width="2"/>
  <path d="M0-14 4-6 14-4 7 3 9 13 0 8 -9 13 -7 3 -14-4 -4-6Z" stroke-linejoin="round" stroke="${use('ochre')}" stroke-width="2" fill="${use('ochre')}"/>
  <path d="M0-14 4-6 14-4 7 3 9 13 0 8 -9 13 -7 3 -14-4 -4-6Z" transform="translate(-.5 -2)" stroke-linejoin="round" stroke="#fff7d4" stroke-width="2" fill="${use('custard')}"/></g>`;
 let object='',spark='gold';
 if(kind==='ong'){
   const bag='M66 58H152Q163 58 166 70L177 120C182 153 141 173 114 154Q109 150 103 154C72 173 32 151 39 118L52 70Q54 58 66 58Z';
   const loop='M78 63V43C78 3 139 3 139 43V63';
   const play='M96 91Q95 86 100 87L129 103Q134 106 129 110L100 127Q95 129 96 123Z';
   object=`<g transform="rotate(-7 108 94)">
    <g class="ong-handle" fill="none" stroke-linecap="round">
     <path d="${loop}" stroke="#15121d" transform="translate(1.4 2)" stroke-width="10.5"/>
     <path d="${loop}" stroke="${use('lacquer')}" stroke-width="11"/>
     ${shine('M75.5 49V43Q76.5 18 103 15',1.8,.38)}
    </g>
    <path d="${bag}" transform="translate(4 5)" fill="${use('rim')}"/>
    <path d="${bag}" stroke="${use('red')}" stroke-width="1.3" fill="${use('coral',true)}"/>
    ${shine('M47 107L55 72Q57 61 68 61H125',2.8,.5)}
    ${shine('M142 155Q168 151 172 134',1.6,.32)}
    <g class="ong-play">
      <path d="${play}" transform="translate(.8 3)" fill="#a9092f" opacity=".53"/>
      <path d="${play}" transform="translate(0 1.8)" fill="#ffb3ba"/>
      <path d="${play}" fill="${use('milk',true)}"/>
    </g>
    <g transform="translate(156 64) rotate(7)"><g class="ong-badge">
     <ellipse cx="1.2" cy="3.5" rx="24" ry="24.6" fill="#ba1038" opacity=".66"/>
     <circle cy="1.9" r="24" fill="${use('edge')}"/>
     ${ball(0,0,24,'milk')}${ball(0,0,20,'tab')}
     <path d="M-7-5C-6-15 11-13 7-3C5 1-5 5-7 10H8" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="5.3"/>
     ${shine('M-16-7Q-13-14-6-16',2,.55)}
    </g></g></g>`;
 }else if(kind==='won'){
   object=`<g transform="rotate(-7 110 105)">
    ${box(43,69,134,81,14,'blue','blue',5)}
    <path d="M44 78 97 37Q110 27 123 37L176 77 110 128Z" fill="${use('blue')}"/>
    <g class="guide-rise">
     ${box(61,30,98,98,12,'milk','edge',4)}
     <g transform="translate(110 62)"><g class="guide-prize">${coin}</g></g>
     ${box(85,94,50,5,2.5,'edge')}
    </g>
    <path d="M43 78 111 118 177 78V138Q177 151 163 151H57Q43 151 43 137Z" fill="${use('glass')}"/>
    <path d="M44 143 96 108Q110 99 124 108L176 143Q172 152 162 152H56Q47 151 44 143Z" fill="${use('ocean')}"/>
    ${shine('M46 82 92 109 M128 109 174 82',1.8,.5)}${shine('M49 141 95 110Q108 101 122 109',1.4,.46)}
    <g transform="translate(110 113) scale(.78)">
     <path d="M0 23C-46-2-15-22 0-6C16-22 46-2 0 23" transform="translate(0 3)" fill="${use('berry')}"/>
     <path d="M0 23C-46-2-15-22 0-6C16-22 46-2 0 23" fill="${use('red',true)}"/>
     ${shine('M-18 0q1-7 9-7',3)}
    </g></g>`;
 }else if(kind==='shop'){
   const scallop=n=>{
     const red=n%2===0,x=35+n*30,l=52+n*23;
     return `<path d="M${l} 40H${l+23}L${x+30} 76V81a15 14 0 0 1-30 0V76Z" fill="${use(red?'berry':'edge')}"/>
      <path d="M${l} 39H${l+23}L${x+30} 74H${x}Z" fill="${use(red?'red':'milk')}"/>
      <path d="M${x} 73H${x+30}v4a15 14 0 0 1-30 0Z" fill="${use(red?'red':'milk',true)}"/>`;
   };
   object=`<g transform="rotate(-5 109 102)">
    ${box(48,58,124,90,11,'milk','edge',5)}
    ${box(61,93,51,40,8,'blue','edge',3)}
    ${box(63,96,47,36,6,'glass')}
    ${shine('M74 119 88 102 M86 123 99 107',4.5,.44)}
    ${box(121,86,37,60,6,'ink','edge',3)}${box(124,89,31,57,4,'ocean')}
    ${ball(131,119,3.7,'gold')}
    ${box(40,143,140,9,4.5,'milk','edge',3)}
    <path d="M48 79H172V94q-9 7-17 3a15 13 0 0 1-30 0a15 13 0 0 1-30 0a15 13 0 0 1-30 0q-7 4-17-1" fill="#354c8c" opacity=".16"/>
    <g class="guide-awning">${[0,1,2,3,4].map(scallop).join('')}${box(51,31,117,13,6.5,'red','berry',2)}${shine('M58 34H156',2.1,.45)}</g>
    <g class="guide-medallion">${mark(165,127,24)}</g>
   </g>`;
 }else if(kind==='talk'){
   const back='M76 38H146Q179 38 179 71V85Q179 109 163 115L166 132Q166 138 160 134L137 117H76Q48 117 48 89V68Q48 38 76 38Z';
   const front='M64 62H122Q148 62 148 90V107Q148 134 119 134H82L59 151Q53 154 54 146L57 132Q35 126 35 104V94Q35 62 64 62Z';
   object=`<g transform="rotate(9 128 84)">
     <g class="guide-reply"><path d="${back}" transform="translate(3 5)" fill="${use('blue')}"/>
       <path d="${back}" fill="${use('glass',true)}"/>${shine('M83 42H144Q161 42 168 54',3,.63)}</g>
   </g><g transform="rotate(-8 91 110)">
    <g class="guide-say">
     <path d="${front}" transform="translate(2 6)" fill="${use('berry')}"/>
     <path d="${front}" fill="${use('red',true)}"/>
     ${shine('M43 82Q49 66 69 66H112',3,.58)}
     ${[65,92,119].map(x=>`<g class="guide-syllable"><circle cx="${x+1}" cy="102" r="8.9" fill="#a61442" opacity=".48"/>${ball(x,98,8.9,'milk')}</g>`).join('')}
    </g>
   </g>`;
 }else if(kind==='profile'){
   object=`<g class="guide-pass"><g transform="rotate(-8 110 93)">
     ${box(41,40,137,104,23,'milk','edge',7)}
     ${shine('M48 67Q48 46 71 46H138',3,.98)}
     <rect x="90" y="48" width="40" height="10" rx="5" fill="#91a4c3"/>
     ${box(97,20,26,34,9,'red','berry',2)}
     ${shine('M101 37V31Q101 24 108 24',2.8,.6)}
     ${ball(85,98,29,'glass')}
     <g class="guide-avatar">
      ${ball(85,90,13,'milk')}<path fill="${use('milk')}" d="M63 116C63 96 107 96 107 116Q86 137 63 116"/>
     </g>
     ${box(123,82,39,9,4.5,'ocean','blue',2)}${box(123,103,28,8,4,'edge')}
    </g></g>`;
 }else if(kind==='identity'||kind==='review'){
   const review=kind==='review';
   object=`<g transform="rotate(-9 108 89)">
    ${box(47,34,124,111,22,review?'milk':'ocean',review?'edge':'blue',6)}
    ${shine('M52 61Q51 38 72 38H142',2.2,.5)}
    ${review?`${box(74,23,69,24,10,'ocean','blue',3)}${box(69,64,71,9,4.5,'ocean')}${box(69,83,52,8,4,'edge')}${box(69,102,62,8,4,'edge')}`:
      `<circle cx="86" cy="87" r="28" fill="#2855cc" opacity=".35"/>${ball(86,76,13,'milk')}<path d="M65 105Q66 90 86 90T107 105Q87 120 65 105" fill="${use('milk')}"/>
       ${box(122,73,33,8,4,'milk')}${box(122,90,24,8,4,'edge')}`}
   </g><g class="guide-medallion">${mark(158,124,29)}</g>`;
 }else if(kind==='street'){
   object=`<g transform="rotate(-8 108 117)">
     <path d="M30 133 48 78 86 90 128 75 170 85 187 141 135 132 83 149Z" fill="${use('blue')}" stroke-linejoin="round" stroke="${use('blue')}" stroke-width="7"/>
     <path d="M30 129 48 74 86 86 128 71 170 81 187 137 135 128 83 145Z" fill="${use('glass')}" stroke-linejoin="round" stroke="${use('glass')}" stroke-width="7"/>
     <path d="M86 83 128 67 135 132 83 149" fill="${use('ocean')}"/>
     <path d="M38 109 83 123 153 92 177 109M71 82 55 136M113 110 147 133" fill="none" stroke="white" stroke-width="6" opacity=".7"/>
   </g><ellipse cx="110" cy="119" rx="19" ry="5" fill="#27429c" opacity=".35"/>
   <g class="guide-map-pin"><path d="M113 117C103 117 73 75 73 55a40 38 0 1 1 80 0C153 75 121 117 113 117Z" fill="${use('berry')}"/>
   <path d="M110 115C100 115 70 73 70 53a40 38 0 1 1 80 0C150 73 118 115 110 115Z" fill="${use('red',true)}"/>
   <circle cx="110" cy="51" r="17.5" fill="${use('berry')}"/>${ball(110,53,15,'milk')}${shine('M79 45Q83 26 103 22',4,.45)}</g>`;
 }else if(kind==='bank'){
   object=`<g transform="rotate(-8 110 100)">
     ${box(40,65,133,78,15,'blue','blue',4)}
     <g transform="translate(94 61) scale(1.56)"><g class="guide-prize">${coin}</g></g>
     ${box(40,78,136,72,15,'ocean','blue',4)}
     ${shine('M44 97Q43 81 63 81H136',2,.56)}
     ${box(131,96,52,35,11,'ink','blue',4)}${ball(146,113,7,'gold')}
    </g>`;
 }else if(kind==='album'){
   object=`<g transform="rotate(11 117 94)">
    <g class="album-back">${box(58,30,126,102,17,'red','berry',5)}
    ${shine('M64 50q0-16 14-16h67',2.4,.6)}</g></g>
    <g transform="rotate(-9 106 101)">
      ${box(36,48,139,99,16,'milk','edge',6)}
      ${box(45,56,121,76,10,'glass')}
      ${ball(137,78,13,'gold')}
      <path d="M45 113 72 85Q79 78 86 84l29 27 18-15q6-6 13 0l20 18v8q0 10-10 10H55q-10 0-10-10Z" fill="${use('ocean')}"/>
      <path d="M45 121 73 99q6-5 12 0l41 33H55q-10 0-10-10Z" fill="${use('blue')}"/>
      ${shine('M48 73q0-13 12-13h46',2,.67)}
    </g>`;
 }else if(kind==='calendar'){
   object=`<g transform="rotate(-8 110 94)">
     ${box(42,36,139,111,17,'milk','edge',6)}
     <path d="M42 74V53q0-17 17-17h105q17 0 17 17v21Z" fill="${use('red')}"/>
     ${shine('M46 60q0-19 16-19h87',2.3,.65)}
     ${[73,146].map(x=>box(x,22,13,31,6,'ink','berry',3)).join('')}
     <g class="calendar-days">${[65,95,125,155].map((x,i)=>ball(x,95,6.9,'edge')+ball(x,121,6.9,i===1?'red':'edge')).join('')}</g>
     ${ball(159,123,25,'blue')}${ball(159,120,24,'ocean')}
     <path d="M148 119l8 8 14-16" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
     ${shine('M141 115q6-13 19-14',2.4,.64)}
    </g>`;
 }else if(kind==='inspect'){
   object=`<g transform="rotate(-9 104 88)">
    ${box(46,30,108,104,22,'milk','edge',6)}
    ${box(66,52,56,9,4.5,'ocean')}${box(66,74,62,8,4,'edge')}${box(66,93,41,8,4,'edge')}
    ${shine('M52 58Q51 33 74 33H135',3,.8)}
   </g>
   <g class="od-magnify">
    <g transform="translate(131 95) rotate(-39)">
     ${box(-11,32,22,53,11,'red','berry',3)}${box(-12,34,24,13,6,'edge','blue',2)}
     ${shine('M-7 52V74',2,.57)}
    </g>
    <circle cx="131" cy="100" r="40" fill="${use('blue')}"/>
    ${ball(131,95,40,'ocean')}${ball(131,95,31,'ink')}${ball(131,97,29,'glass')}
    <ellipse cx="121" cy="86" rx="14" ry="8" fill="white" opacity=".34" transform="rotate(-34 121 86)"/>
    ${shine('M98 87Q108 56 143 61',2.8,.73)}
    ${box(125,77,12,25,6,'milk','edge',1)}${ball(131,112,6,'milk')}
   </g>`;
 }else if(kind==='announce'){
   object=`<g transform="rotate(-15 105 90)">
     <g transform="rotate(-12 80 114)">${box(66,93,25,57,12,'blue','ink',4)}${shine('M71 113v22',3,.38)}</g>
     <path d="M66 65Q112 61 143 31V146Q107 112 66 107Z" fill="${use('edge')}"/>
     <path d="M66 61Q112 55 143 24V139Q107 107 66 103Z" fill="${use('milk')}"/>
     ${box(34,60,43,45,16,'red','berry',4)}${shine('M38 78Q38 65 51 64H62',3,.62)}
     <ellipse cx="145" cy="86" rx="29" ry="59" fill="${use('rim')}"/>
     <ellipse cx="148" cy="81" rx="29" ry="59" fill="${use('red')}"/>
     <ellipse cx="150" cy="81" rx="21" ry="48" fill="${use('berry')}"/>
     <ellipse cx="147" cy="81" rx="12" ry="20" fill="${use('gold',true)}"/>
     ${shine('M123 64Q128 25 146 25',3,.64)}
     <path d="M183 79h17m-19 -18 11 -10m-11 45 12 9" class="guide-glint" fill="none" stroke="${use('gold')}" stroke-width="7" stroke-linecap="round"/>
   </g>`;
 }else if(kind==='instagram'){
   // A lacquered social camera: a raised porcelain outline, moving catchlight,
   // separate rear shell, and an inset lens with a second bevel.
   paint.set(stem+'-sky',`<linearGradient id="${stem}-sky" x1=".15" y1="1" x2=".76" y2="0">
      <stop stop-color="#ffa240"/><stop offset=".3" stop-color="#ff5c55"/><stop offset=".66" stop-color="#e12888"/><stop offset="1" stop-color="#8245e6"/></linearGradient>
      <radialGradient id="${stem}-sun" cx=".07" cy=".98" r=".65"><stop stop-color="#ffe678"/><stop offset="1" stop-color="#ffae32" stop-opacity="0"/></radialGradient>
      <linearGradient id="${stem}-lip" x2=".94" y2=".78"><stop stop-color="#ffa648"/><stop offset=".4" stop-color="#cd265e"/><stop offset=".8" stop-color="#8c217a"/><stop offset="1" stop-color="#5332aa"/></linearGradient>`);
   const lens=`<rect x="68" y="43" width="84" height="84" rx="26"/><circle cx="110" cy="85" r="20.5"/>`;
   object=`<g transform="rotate(-11 110 91)"><g class="od-social-body">
      <rect x="50" y="31" width="126" height="126" rx="37" fill="url(#${stem}-lip)"/>
      <rect x="47" y="23" width="126" height="126" rx="37" fill="url(#${stem}-sky)"/>
      <rect x="47" y="23" width="126" height="126" rx="37" fill="url(#${stem}-sun)"/>
      <g fill="none" stroke-width="9.4"><g transform="translate(1.8 3)" stroke="#8d285f" opacity=".48">${lens}</g>
       <g stroke="${use('milk')}">${lens}</g></g>
      ${ball(135,60,6.3,'milk')}${shine('M53 63 Q53 32 84 29 L113 29',3.4,.53)}
      ${shine('M72 72 Q72 47 98 47',1.7,.7)}
      <path fill="white" opacity=".11" d="M48 62Q48 24 86 24H133Q156 24 167 42C145 51 103 90 48 91Z"/>
      <g class="od-social-flare">${shine('M98 84 Q100 74 111 73',3.4,.9)}${ball(119,94,2.9,'milk')}</g>
      <g class="od-social-heart" transform="translate(145 108)">
        <path id="${stem}-heart" fill="${use('berry')}" d="M21 39C15 34 0 25 0 13C0 2 12 -3 21 7C30 -3 42 2 42 13C42 24 28 34 21 39Z"/>
        <path fill="${use('coral')}" d="M21 35C15 30 0 21 0 9C0 -2 12 -7 21 3C30 -7 42 -2 42 9C42 20 28 30 21 35Z"/>
        ${shine('M6 10Q6 4 12 4',2.7,.85)}
      </g>
    </g></g>`;
 }else if(kind==='camera'){
   object=`<g transform="rotate(-8 110 100)">
     ${box(79,28,55,30,10,'ocean','blue',3)}${box(145,41,21,14,5,'red','berry',2)}
     ${box(35,51,150,90,20,'ocean','blue',6)}${ball(108,99,39,'ink')}${ball(108,95,36,'milk')}${ball(108,95,30,'ink')}${ball(108,95,23,'blue')}${ball(108,95,15,'ink')}
     ${shine('M93 91q1 -10 12 -12',5)}
     <g class="guide-glint">${box(149,64,22,12,5,'custard')}${ball(154,66,4.2,'milk')}</g>
    </g>`;
 }else{
   object=`<g transform="rotate(-5 110 96)">
     <path d="M43 69 116 43 179 67 112 96Z" fill="${use('custard')}"/>
     <path d="M43 69 112 96 112 158 43 128Z" fill="${use('gold')}"/>
     <path d="M112 96 179 67 179 129 112 158Z" fill="${use('ochre')}"/>
     <path d="M70 59 90 52 151 79 132 87Z" fill="${use('milk')}"/><path d="M132 87 151 79 151 102 132 110Z" fill="${use('edge')}"/>
     ${shine('M50 75 107 98',2.6,.5)}
     <g class="guide-map-pin">${ball(157,49,25,'ocean')}<path d="M146 49h20m-7-7 7 7-7 7" stroke="white" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
   </g>`;
 }
 const scene=`<ellipse class="guide-ground" cx="110" cy="166" rx="76" ry="10" fill="url(#${stem}-shadow)"/>
  <g class="guide-object">${object}</g>
  <g class="guide-glint"><path d="M183 15Q185 27 195 28Q185 30 183 41Q181 30 171 28Q181 27 183 15" fill="${use(spark)}"/>
  ${ball(33,48,5,'lav')}${ball(192,106,3.5,'mint')}</g>`;
 return `<svg class="guide-icon" width="220" height="184" viewBox="0 0 220 184" focusable="false" aria-hidden="true"><defs>${[...paint.values()].join('')}<radialGradient id="${stem}-shadow"><stop stop-color="#284779" stop-opacity=".23"/><stop offset="1" stop-color="#4061ad" stop-opacity="0"/></radialGradient></defs>${scene}</svg>`;
}

function paymentSymbol(state){
 const complete=state==='done',card=state==='link';
 const ramp=(id,colors,axis='x')=>{
   const attr=axis==='spot'?'cx="31%" cy="12%" r="87%"':
     axis==='x'?'x2="100%" y2="0%"':axis==='y'?'x2="0%" y2="100%"':'x2="78%" y2="100%"';
   const tag=axis==='spot'?'radialGradient':'linearGradient';
   return `<${tag} id="pt-${id}" ${attr}>${colors.split(' ').map((c,n,a)=>{
     const [hex,alpha]=c.split('/');
     return `<stop offset="${n/(a.length-1)}" stop-color="#${hex}" stop-opacity="${alpha||1}"/>`;
   }).join('')}</${tag}>`;
 };
 const round=(x,y,r,color)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="url(#pt-${color})"/>`;
 const gradients=[
   ramp('light','ffffff/.96 ffffff/.35 ffffff/0','diagonal'),
   ramp('ice','ffffff ecf8ff d4e4ff','y'),
   ramp('skim','ffffff/.05 ffffff/.91 ffffff/.15','x')
 ];
 let body='',tool='';
 if(!card){
   gradients.push(
     ramp('wall',complete?'219586 048d81 30b793 066c60':'faba3c ff9b17 ffbd22 ec6a11','diagonal'),
     ramp('rim',complete?'cbfff4 63efd0 26c497 24ac8f':'fff8c2 ffe977 ffcb35 ffa523','diagonal'),
     ramp('inner',complete?'039781 13b994 b4ffea':'ed901a ffb02e fff08a','diagonal'),
     ramp('face',complete?'75edd0 32dcac 18c6a0 08ad84':'fff099 ffde4b ffc52e ffa613','spot'),
     ramp('glyph',complete?'0bad81 008775':'ffb319 d8780a','y'),
     ramp('front',complete?'ffffff ffffff e0fff7':'ffffff ffffff fff9d8','y')
   );
   const glyph=complete?'M-21 0L-6 15L23-15':'M-21-15L-11 16L0-12L10 16L21-15M-23-2H23';
   const mark=(y,shade,width)=>`<path d="${glyph}" fill="none" stroke="url(#pt-${shade})" stroke-linecap="round" stroke-linejoin="round" stroke-width="${width}" transform="translate(0 ${y})"/>`;
   const stroke=complete?10:6.7;
   body=`<g class="money-disc"><g transform="translate(${complete?'80 58':'65 57'}) rotate(${complete?-6:-13}) scale(.94 1)">
     <path d="M0-46H6A46 46 0 0 1 6 46H0Z" fill="url(#pt-wall)"/>
     ${round(0,0,46,'rim')}${complete?'':round(0,.7,38.7,'inner')}${round(0,1.5,complete?44:36.8,'face')}
     <path d="M-43-9A44 44 0 0 1 17-41" stroke="url(#pt-skim)" fill="none" stroke-width="2" stroke-linecap="round"/>
     ${mark(2.8,'glyph',stroke+1)}${mark(1.5,'ice',stroke)}${mark(0,'front',stroke)}
    </g></g>`;
 }else{
   gradients.push(ramp('plastic','bfe6ff 77b7ff 5284fc 4245d8','diagonal'),ramp('chip','fffba6 ffc249 ff982f','diagonal'));
   body=`<g class="money-disc"><g transform="translate(69 57) rotate(-14)">
    <rect x="-51" y="-32" rx="12" width="104" height="70" fill="#374bcb"/>
    <rect x="-51" y="-36" rx="12" width="104" height="70" fill="url(#pt-plastic)"/>
    <path d="M-50-24Q-50-35-38-35H40" fill="none" stroke="url(#pt-skim)" stroke-width="2"/>
    <rect x="-38" y="-22" width="22" height="17" rx="4" fill="url(#pt-chip)"/>
    <path d="M-37 16H-30M-21 16H-14M-5 16H2" stroke="white" opacity=".94" stroke-linecap="round" stroke-width="5"/>
    </g></g>`;
 }
 if(!complete){
   gradients.push(
     ramp('body','4e83e4 3471ee 2849a8 162c75','diagonal'),
     ramp('glass','e5f7ff/.85 e7f3ff/.44 9fcaff/.40 81b6ff/.68','spot'),
     ramp('frame','d1ecff 82baff 6096ff 3969f5','diagonal'),
     ramp('grip','73a9ff 437eff 3262f2 294dc1 213697')
   );
   if(card){
     tool=`<g class="money-glass">${round(109,80,29,'body')}${round(108,77,29,'ice')}${round(108,77,25,'light')}
       <path d="M108 63V77L119 82" fill="none" stroke="#366beb" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g>`;
   }else{
     tool=`<g class="money-glass">
       <g transform="translate(103 68) rotate(-44)">
         <rect x="-5.5" y="20" width="11" height="18" rx="4" fill="url(#pt-body)"/>
         <rect x="-8" y="31" width="16" height="30" rx="8" fill="url(#pt-grip)"/>
         <path d="M-4 38V52" stroke="url(#pt-skim)" stroke-width="2" stroke-linecap="round" opacity=".55"/>
       </g>
       <circle cx="104.5" cy="70" r="26.2" stroke="url(#pt-body)" stroke-width="8" fill="none"/>
       ${round(103,68,24,'glass')}
       <circle cx="102" cy="67" r="26" fill="none" stroke="url(#pt-frame)" stroke-width="7.5"/>
       <path d="M73 65A29 29 0 0 1 119 43" stroke="url(#pt-skim)" stroke-width="1.8" fill="none" stroke-linecap="round"/>
       <path d="M87 64A16 16 0 0 1 98 53" fill="none" stroke="white" opacity=".9" stroke-width="4.5" stroke-linecap="round"/>
       <path d="M115 80A18 18 0 0 1 107 84" stroke="#fff" opacity=".62" stroke-width="1.7" fill="none" stroke-linecap="round"/>
     </g>`;
   }
 }
 const highlight=complete?'#40cfab':card?'#548aff':'#ffb525';
 return `<svg aria-hidden="true" viewBox="0 0 160 134" width="160" height="134" focusable="false">
  <defs>${gradients.join('')}<radialGradient id="pt-shadow"><stop stop-color="#324b85" stop-opacity=".19"/><stop offset="1" stop-color="#5972a8" stop-opacity="0"/></radialGradient></defs>
  <ellipse class="money-shadow" cx="80" cy="119" rx="53" ry="7.5" fill="url(#pt-shadow)"/>
  ${body}${tool}
  <path class="money-star" fill="${highlight}" transform="translate(${complete?'134 24':'129 22'})" d="M0-10C1-3 3-1 9 0C3 1 1 3 0 10C-1 3-3 1-9 0C-3-1-1-3 0-10"/>
  <circle cx="${complete?24:14}" cy="87" r="3.2" fill="${highlight}" opacity=".76"/>
 </svg>`;
}

window.OngSymbols=Object.freeze({ic,guideSymbol,paymentSymbol});
})();
