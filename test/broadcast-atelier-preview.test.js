'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom'),Preview=require('../public/broadcast-atelier-preview');
const materialIds=['porcelain-native','graphite-glass','cinema-scarlet','signal-modern','daylight-air','bronze-vault','oled-live'].map(id=>'material-'+id),visibleIds=[...materialIds.filter(id=>!['material-porcelain-native','material-signal-modern','material-bronze-vault'].includes(id)),'material-clab-throne','material-rtb-signal','material-grand-palace','national-stage','clab-gallery'];
test('collection previews allow only registered themes and never inherit caller channel data',()=>{
 assert.equal(Preview.themes.length,40);assert.equal(new Set(Preview.themes.map(t=>t.id)).size,40);
 assert.equal(Preview.defaultTheme,'material-graphite-glass');assert.equal(Preview.supported(Preview.defaultTheme),true);
 assert.deepEqual(Preview.themes.map(t=>t.id),require('../public/broadcast-themes').presets.map(t=>t.id));
 assert.deepEqual(Preview.groups().flatMap(group=>group.themes.map(theme=>theme.id)),visibleIds);
 assert.equal(Preview.data('../bad',new URLSearchParams()),null);assert.equal(Preview.supported('base'),true);
 for(const theme of Preview.themes)for(const variant of ['normal','long','empty']){
  const preset=require('../public/broadcast-themes').resolve(theme.id);assert.equal(theme.name,preset.name);assert.equal(theme.description,preset.description);
  const data=Preview.data(theme.id,new URLSearchParams({previewCase:variant,channel:'production'}));
  assert.equal(data.channel.broadcastTheme,theme.id);assert.equal(data.channel.id,'atelier-preview');assert.equal(data.channel.broadcastProfile,'standard');assert.equal(data.channel.dataAdapter,'platform');
  assert.ok(data.items.every(i=>i.channelId==='atelier-preview'));assert.ok(!theme.background||(theme.background.startsWith('/assets/broadcast-')||theme.background.startsWith('/assets/clab-throne/')));assert.equal(theme.frame,'');
  if(variant==='empty'){assert.equal(data.items.length,0);assert.equal(data.state.mode,'standby');assert.equal(data.state.activeItemId,'');}else assert.equal(data.state.mode,'live');
 }
});

test('selected material previews use their own clean P4 and comparison artwork',()=>{
 for(const id of materialIds){const theme=Preview.resolve(id),slug=id.slice('material-'.length);assert.equal(theme.background,'/assets/broadcast-materials/'+slug+'.webp');assert.equal(theme.backgroundDownload,theme.background);assert.equal(theme.thumbnail,'/assets/broadcast-materials/'+slug+'-preview.webp');assert.equal(theme.frame,'');for(const asset of [theme.background,theme.thumbnail])assert.ok(fs.existsSync(require('node:path').join(__dirname,'../public',asset)),asset);}
});
test('each material and legacy sample returns fresh state and wide/tall placements remain on the stage',()=>{
 for(const id of [...materialIds,'royal-lacquer']){
 const first=Preview.data(id,new URLSearchParams());first.state.layoutPlacements['p2-info'].x=200;first.items[0].name='changed';
 const next=Preview.data(id,new URLSearchParams());assert.notEqual(next.items[0].name,'changed');assert.notEqual(next.state.layoutPlacements['p2-info'].x,200);
 for(const size of ['normal','compact','wide','tall']){
  const placements=Preview.data(id,new URLSearchParams({previewSize:size})).state.layoutPlacements;
  for(const b of Object.values(placements)){assert.ok(b.x>=0&&b.y>=0);assert.ok(b.x+b.width<=100&&b.y+b.height<=100);}
  if(size!=='normal'){for(const slot of ['p2-info','p2-progress','p2-bidders'])assert.equal(placements[slot].autoWidth,false);assert.equal(placements['p2-info'].rightEdge,placements['p2-info'].x+placements['p2-info'].width);}
 }
 }
});
async function background(search,reply){
 const {document,window}=parseHTML('<html><body><img id="background" hidden></body></html>'),calls=[],timers=[];let poll,hidden=false;window.CreoBroadcastAtelierPreview=Preview;window.CreoP4Vendors=require('../public/broadcast-p4-vendors');
 Object.defineProperty(document,'hidden',{get:()=>hidden});
 const context={document,window,location:{search},URLSearchParams,AbortSignal,AbortController,setInterval:(fn,delay)=>(poll=fn,timers.push(delay),1),clearInterval(){},fetch:async(url,options)=>{calls.push({url,options});const value=typeof reply==='function'?await reply(url,calls.length):reply;if(value instanceof Error)throw value;return{ok:true,json:async()=>value};},CreoBroadcastAtelierPreview:Preview};
 vm.runInNewContext(fs.readFileSync(require.resolve('../public/broadcast-background.js'),'utf8'),context);await new Promise(r=>setImmediate(r));
 return {image:document.querySelector('img'),document,window,calls,poll,timers,setHidden(value){hidden=value;document.dispatchEvent(new window.Event('visibilitychange'));}};
}
test('fixed background sources never call an API and unknown themes stay transparent',async()=>{
 const f=await background('?theme=royal-lacquer');assert.equal(f.calls.length,0);assert.equal(f.image.getAttribute('src'),Preview.resolve('royal-lacquer').background);
 for(const q of ['', '?theme=base','?channel=../../bad']){const b=await background(q);assert.equal(b.calls.length,0);assert.equal(b.image.hasAttribute('hidden'),true);assert.equal(b.image.getAttribute('src'),null);}
});
test('channel background reads only its own channel and fails transparent on error or mismatch',async()=>{
 const f=await background('?channel=sample',{channel:{id:'sample',broadcastTheme:'rtb-optic'}});assert.equal(f.calls.length,1);assert.equal(f.calls[0].url,'/api/platform/channels/sample/broadcast?page=1');assert.equal(f.calls[0].options.method,undefined);assert.equal(f.image.getAttribute('src'),Preview.resolve('rtb-optic').background);
 for(const reply of [Error('offline'),{channel:{id:'other',broadcastTheme:'rtb-optic'}},{channel:{id:'sample',broadcastTheme:'base'}}]){const b=await background('?channel=sample',reply);assert.equal(b.image.hasAttribute('hidden'),true);assert.equal(b.image.getAttribute('src'),null);}
});

test('native preview reuses existing background assets and keeps the decorative frame empty',()=>{
 const native=Preview.resolve('native-studio');assert.equal(native.frame,'');
 assert.equal(native.background,Preview.resolve('gallery-white').background);
 assert.equal(native.backgroundDownload,Preview.resolve('gallery-white').backgroundDownload);
 assert.equal(native.thumbnail,'/assets/broadcast-atelier/native-studio-preview.webp');assert.notEqual(native.thumbnail,native.background);
 for(const asset of [native.background,native.backgroundDownload,native.thumbnail])assert.equal(fs.existsSync(require('node:path').join(__dirname,'../public',asset)),true,asset);
});
test('the separate classic preview keeps the legacy renderer and uses fictional vendor roles',()=>{
 const theme=Preview.resolve('national-stage'),Themes=require('../public/broadcast-themes');assert.equal(theme.name,'전크자 · 기존 컬러');assert.equal(theme.classic,true);assert.equal(Themes.resolve(theme.id).native,undefined);assert.equal(Themes.layoutTheme(theme.id),'national-stage');assert.equal(Themes.presets.filter(t=>t.id===theme.id).length,1);
 const data=Preview.data(theme.id,new URLSearchParams());assert.equal(data.channel.broadcastTheme,'national-stage');assert.equal(data.state.hostRole1,'느티게코');assert.equal(data.state.hostRole2,'별빛크레');assert.equal(fs.existsSync(require('node:path').join(__dirname,'../public',theme.thumbnail)),true);
 const f=gallery('?theme=national-stage&page=2');assert.equal(f.document.getElementById('theme').value,'national-stage');const url=new URL(f.document.getElementById('broadcast-preview').getAttribute('src'),'https://test.invalid');assert.equal(url.searchParams.get('previewTheme'),'national-stage');assert.equal(url.searchParams.get('page'),'2');assert.deepEqual(f.calls,[]);
});

function gallery(search){
 const {document,window}=parseHTML(fs.readFileSync(require.resolve('../public/broadcast-theme-gallery.html'),'utf8')),history=[],calls=[];
 for(const select of document.querySelectorAll('select')){let value='';Object.defineProperty(select,'value',{get:()=>value,set:next=>{value=next},configurable:true});}
 window.CreoBroadcastAtelierPreview=Preview;
 vm.runInNewContext(fs.readFileSync(require.resolve('../public/broadcast-theme-gallery.js'),'utf8'),{window,document,location:{search},URLSearchParams,ResizeObserver:class{observe(){}},history:{replaceState:(_state,_title,url)=>history.push(url)},fetch:()=>{calls.push('fetch');throw Error('gallery must not call APIs');}});
 return {document,window,history,calls};
}

test('gallery defaults to the selected graphite material without writes and preserves explicit visible selection',()=>{
 for(const query of ['', '?theme=unknown', '?theme=material-graphite-glass&page=2']){
  const f=gallery(query),id=query.includes('material-graphite-glass')?'material-graphite-glass':'material-graphite-glass',theme=Preview.resolve(id),page=query.includes('page=2')?'2':'1';
  assert.equal(f.document.getElementById('theme').value,id);assert.match(f.document.getElementById('collection-title').textContent,/9개$/);
  assert.equal(f.document.querySelectorAll('#theme-grid button').length,visibleIds.length);assert.deepEqual([...f.document.querySelectorAll('#theme-grid button')].map(button=>button.dataset.theme),visibleIds);assert.equal(f.document.querySelectorAll('#theme-grid [aria-pressed="true"]').length,1);assert.equal(f.document.querySelector('#theme-grid [aria-pressed="true"]').dataset.theme,id);
  for(const image of f.document.querySelectorAll('#theme-grid img'))assert.ok(new URL(image.getAttribute('src'),'https://test.invalid').searchParams.get('v'));
  assert.equal(f.document.getElementById('studio').getAttribute('src'),theme.background);assert.equal(f.document.getElementById('download-background').getAttribute('href'),theme.backgroundDownload);
  const preview=new URL(f.document.getElementById('broadcast-preview').getAttribute('src'),'https://test.invalid');assert.equal(preview.searchParams.get('previewTheme'),id);assert.equal(preview.searchParams.get('page'),page);assert.equal(preview.searchParams.has('channel'),false);assert.deepEqual(f.calls,[]);
  const img=f.document.getElementById('studio');img.dispatchEvent(new f.window.Event('load'));assert.doesNotMatch(f.document.getElementById('preview-status').textContent,/배경 이미지를 불러오지/);
 }
});

test('gallery hides retired choices and redirects retired gallery queries to a visible material without writes',()=>{
 const initial=gallery('');
 assert.equal(initial.document.querySelector('[data-theme-group="previous"]'),null);assert.equal(initial.document.querySelectorAll('[data-theme-group="materials"] button').length,7);assert.equal(initial.document.querySelectorAll('[data-theme-group="national"] button').length,2);assert.deepEqual(initial.calls,[]);
 const selected=gallery('?theme=carbon-grid&page=2');assert.equal(selected.document.querySelector('[data-theme="carbon-grid"]'),null);assert.equal(selected.document.querySelector('option[value="carbon-grid"]'),null);assert.equal(selected.document.getElementById('theme').value,Preview.defaultTheme);assert.equal(new URL(selected.document.getElementById('broadcast-preview').getAttribute('src'),'https://test.invalid').searchParams.get('previewTheme'),Preview.defaultTheme);assert.equal(Preview.data('carbon-grid').channel.broadcastTheme,'carbon-grid','retired IDs remain compatible for saved channels and direct outputs');assert.deepEqual(selected.calls,[]);
});

test('gallery uses a white camera backdrop for material themes and preserves explicit comparison backdrops',()=>{
 for(const id of materialIds){const f=gallery('?theme='+id);assert.equal(f.document.getElementById('key-color').value,'white');assert.equal(f.document.getElementById('preview-wrap').dataset.key,'white');assert.equal(f.document.getElementById('background-on').checked,true);assert.deepEqual(f.calls,[]);}
 assert.equal(gallery('?theme=national-stage').document.getElementById('key-color').value,'transparent');
 for(const key of ['white','dark','transparent','green','blue']){const f=gallery('?theme=material-porcelain-native&key='+key);assert.equal(f.document.getElementById('key-color').value,key);assert.equal(f.document.getElementById('preview-wrap').dataset.key,key);assert.equal(new URL(f.history.at(-1),'https://test.invalid').searchParams.get('key'),key);assert.deepEqual(f.calls,[]);}
 const f=gallery('?theme=material-porcelain-native&key=dark'),choice=f.document.getElementById('theme');choice.value='material-graphite-glass';choice.dispatchEvent(new f.window.Event('change'));assert.equal(f.document.getElementById('key-color').value,'dark');assert.equal(f.document.getElementById('preview-wrap').dataset.key,'dark');assert.deepEqual(f.calls,[]);
});

const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('P4 checks a lightweight pulse every five seconds and refreshes changed channel themes',async()=>{
 let changed=false;
 const f=await background('?channel=sample',(url)=>url.endsWith('broadcast-pulse')?{revision:changed?2:1}:{channel:{id:'sample',broadcastTheme:changed?'rtb-research':'cinema-premiere'},revision:changed?2:1});
 assert.deepEqual(f.timers,[5000]);assert.equal(f.calls.length,1);
 f.poll();await flush();assert.equal(f.calls.length,2);assert.ok(f.calls[1].url.endsWith('/broadcast-pulse'));
 changed=true;f.poll();await flush();assert.equal(f.calls.length,4);assert.ok(f.calls[3].url.endsWith('/broadcast?page=1'));
 assert.equal(f.image.getAttribute('src'),Preview.resolve('rtb-research').background);
 assert.ok(f.calls.every(call=>call.options.method===undefined&&call.options.cache==='no-store'));
});
test('P4 channel data wins over a fixed-theme query and hidden pages reject stale responses',async()=>{
 let release;
 const first=new Promise(resolve=>{release=resolve;});
 const f=await background('?channel=sample&theme=royal-lacquer',(_url,n)=>n===1?first:{channel:{id:'sample',broadcastTheme:'rtb-research'},revision:2});
 assert.equal(f.calls.length,1);f.poll();assert.equal(f.calls.length,1,'pending reads must not overlap');
 f.setHidden(true);f.poll();await flush();assert.equal(f.calls.length,1);
 f.setHidden(false);await flush();assert.equal(f.calls.length,2);assert.equal(f.image.getAttribute('src'),Preview.resolve('rtb-research').background);
 release({channel:{id:'sample',broadcastTheme:'royal-lacquer'},revision:1});await flush();
 assert.equal(f.image.getAttribute('src'),Preview.resolve('rtb-research').background,'old response must not replace the resumed channel theme');
});
test('P4 stays transparent while images load and on errors, then retries the channel read',async()=>{
 let offline=false;
 const f=await background('?channel=sample',()=>offline?Error('offline'):{channel:{id:'sample',broadcastTheme:'rtb-research'},revision:1});
 assert.equal(f.image.hidden,true);assert.equal(f.document.body.dataset.backgroundState,'loading');
 f.image.dispatchEvent(new f.window.Event('load'));assert.equal(f.image.hidden,false);assert.equal(f.document.body.dataset.backgroundState,'ready');
 offline=true;f.poll();await flush();assert.equal(f.image.hidden,true);assert.equal(f.image.getAttribute('src'),null);assert.equal(f.document.body.dataset.backgroundState,'error');
 offline=false;f.poll();await flush();assert.ok(f.calls.at(-1).url.endsWith('/broadcast?page=1'));assert.equal(f.image.getAttribute('src'),Preview.resolve('rtb-research').background);
});
test('material gallery shows its P1 background by default, respects an explicit off switch and keeps P2/P3 transparent',()=>{
 const normal=gallery('');assert.equal(normal.document.getElementById('background-on').checked,true);const studio=normal.document.getElementById('studio');studio.dispatchEvent(new normal.window.Event('load'));assert.equal(studio.hidden,false);
 const off=gallery('?theme=material-porcelain-native&background=off');assert.equal(off.document.getElementById('background-on').checked,false);off.document.getElementById('studio').dispatchEvent(new off.window.Event('load'));assert.equal(off.document.getElementById('studio').hidden,true);
 for(const page of ['2','3']){const f=gallery('?theme=material-porcelain-native&page='+page+'&background=on');f.document.getElementById('studio').dispatchEvent(new f.window.Event('load'));assert.equal(f.document.getElementById('studio').hidden,true);assert.equal(f.document.getElementById('background-on').disabled,true);}
});
test('gallery P4 uses only the static background source and preserves the optional preview region',()=>{
 const f=gallery('?theme=national-stage&page=4&region=경기'),frame=f.document.getElementById('broadcast-preview'),url=new URL(frame.getAttribute('src'),'https://test.invalid');
 assert.equal(url.pathname,'/broadcast-background.html');assert.equal(url.searchParams.get('theme'),'national-stage');assert.equal(url.searchParams.get('region'),'경기');assert.equal(url.searchParams.has('channel'),false);
 assert.equal(f.document.getElementById('studio').hidden,true);assert.equal(f.document.getElementById('background-on').disabled,true);assert.equal(f.document.getElementById('sample-case').disabled,true);assert.equal(f.document.getElementById('sample-size').disabled,true);assert.deepEqual(f.calls,[]);
 const {document}=parseHTML('<html><body data-background-state="ready"><img id="background"></body></html>');Object.defineProperty(frame,'contentDocument',{value:document,configurable:true});frame.dispatchEvent(new f.window.Event('load'));assert.match(f.document.getElementById('preview-status').textContent,/P4 배경·정보 레이어/);assert.equal(new URL(f.document.getElementById('open-output').getAttribute('href'),'https://test.invalid').href,url.href);
});
test('studio exposes a separate P4 link for active and fixed preview channels without activating either',()=>{
 const html=fs.readFileSync(require.resolve('../public/broadcast-studio.html'),'utf8'),{document}=parseHTML(html),link=document.getElementById('live-4');assert.ok(link);assert.equal(link.target,'_blank');assert.equal(link.rel,'noopener');
 const source=html.match(/function liveUrl\(channel,page\)\{[^\n]+/)[0],context={operatingChannelId:'active',encodeURIComponent};vm.runInNewContext(source,context);
 assert.equal(context.liveUrl({id:'active'},4),'broadcast-router.html?page=4&live=1');assert.equal(context.liveUrl({id:'pending'},4),'broadcast-router.html?event=pending&page=4&preview=1');
});
