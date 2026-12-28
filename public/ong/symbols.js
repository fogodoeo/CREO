// Navigation and utility glyphs remain monochrome. Rendered illustrations are selected below.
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

// One scene can move. Repeated controls keep the same silhouette as a light still.
const scenes=new Set('ong shop parcel bank waiting done link instagram calendar camera identity street review profile album inspect talk announce won'.split(' '));
const accents={phone:'call',text:'message',card:'card',account:'account',photo:'image',pin:'pin',
  note:'identity',store:'shop',cal:'calendar',wallet:'bank',receipt:'review',folder:'album',
  link:'chain',plus:'add',help:'help',users:'contacts',license:'certificate',bank:'bank',list:'review',
  person:'profile',instagram:'instagram',box:'parcel',done:'done',mic:'announce'};
const reducedData=()=>!!window.navigator?.connection?.saveData;
const motionQuery='(prefers-reduced-motion: no-preference)';
const stillSlots=new Set(['row','room','questions','handoff','opening','entry-setup','edit-item','mini','scene']);
function guideSymbol(kind,slot='lead',paused=false){
 const key=scenes.has(kind)?kind:'ong';
 const url='/ong/media/3d/'+key;
 const version=(key==='waiting'||key==='inspect')?'?v=20261229-lens':'';
 const motion=stillSlots.has(slot)||reducedData()?'':'<source type="image/webp" media="'+(paused?'not all':motionQuery)+'" srcset="'+url+'-motion.webp'+version+'">';
 return '<picture class="od-figurine" aria-hidden="true" data-art="'+key+'">'+motion+
   '<img src="'+url+'.webp'+version+'" width="220" height="184" alt="" decoding="async" draggable="false"></picture>';
}
function paymentSymbol(state,paused=false){
 return guideSymbol(state==='done'||state==='link'?state:'waiting','bill',paused);
}
function play(art,running){
 const source=art.querySelector('.od-figurine source');
 if(source)source.media=running?motionQuery:'not all';
}
function retryStill(img){
 const source=img?.closest?.('.od-figurine')?.querySelector('source');
 if(!source)return false;
 source.remove();
 return true;
}
function spot(key,size=23){
 if(!Object.hasOwn(accents,key))return ic(key,size,1.9);
 const name=accents[key];
 return '<img class="od-spot" data-spot="'+name+'" width="36" height="30" alt="" aria-hidden="true" decoding="async" draggable="false" src="/ong/media/3d/'+name+'.webp">';
}
window.OngSymbols=Object.freeze({ic,guideSymbol,paymentSymbol,spot,play,retryStill,reducedData});
})();
