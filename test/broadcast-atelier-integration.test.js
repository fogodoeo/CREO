'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
const Themes=require('../public/broadcast-themes'),Atelier=require('../public/broadcast-atelier-presets'),Palette=require('../public/broadcast-palette'),Preview=require('../public/broadcast-atelier-preview'),{normalizeChannel}=require('../platform-core');
const live=fs.readFileSync(require.resolve('../public/auction-live.html'),'utf8'),studio=fs.readFileSync(require.resolve('../public/broadcast-studio.html'),'utf8');
const legacy=['base','clab-boxing','pixel','national-stage','recessive-special','jjun-boutique','clab-gallery','departure-blue'];
const materialIds=['porcelain-native','graphite-glass','cinema-scarlet','signal-modern','daylight-air','bronze-vault','oled-live'].map(id=>'material-'+id),visibleIds=[...materialIds.filter(id=>[5,9,16,18].includes(Themes.resolve(id).conceptNumber)),'material-clab-throne','material-rtb-signal','material-grand-palace','national-stage','clab-gallery'];

test('all themes preserve legacy IDs and native layout is independent without changing channel data',()=>{
 assert.deepEqual(Themes.presets.slice(0,8).map(t=>t.id),legacy);assert.equal(Themes.presets.length,40);assert.equal(Atelier.presets.length,32);assert.equal(new Set(Themes.presets.map(t=>t.id)).size,40);
 const source={id:'fixture',name:'테스트',broadcastProfile:'cdcup-tournament',theme:Palette.presets[3].theme,broadcastDefaults:{notice:'유지',layoutPreset:'standard-v1'}},before=normalizeChannel(source),doc={body:{dataset:{broadcastProfile:'cdcup-tournament'}}};
 for(const preset of Atelier.presets){
  assert.equal(preset.atelier,true);assert.equal(Themes.layoutTheme(preset.id),'native-studio');assert.ok(Object.isFrozen(preset));
  assert.equal(preset.native,true);assert.equal(preset.frame,'');assert.equal(preset.studio,Preview.resolve(preset.id).background);assert.equal(preset.prompt,undefined);assert.equal(Themes.frame({broadcastTheme:preset.id}),'','native collections must not mount old decorative frames');
  const channel=normalizeChannel({...source,broadcastTheme:preset.id});assert.equal(channel.broadcastTheme,preset.id);assert.deepEqual({...channel,broadcastTheme:'base'},before);
  Themes.apply(doc,preset.id);assert.deepEqual(doc.body.dataset,{broadcastProfile:'cdcup-tournament',broadcastTheme:'native-studio',broadcastVariant:preset.id,broadcastNative:'1',...(preset.material?{broadcastMaterial:preset.material}:{})});
 }
 for(const id of legacy){Themes.apply(doc,'native-studio');Themes.apply(doc,id);assert.equal(doc.body.dataset.broadcastAtelier,undefined);assert.equal(doc.body.dataset.broadcastNative,undefined);assert.equal(doc.body.dataset.broadcastVariant,id);}
 assert.equal(Themes.frame({broadcastTheme:'native-studio',name:'Native fixture'}),'','native rendering never inherits console, atelier or studio markup');
 Themes.apply(doc,'not-a-theme');assert.equal(doc.body.dataset.broadcastTheme,'base');
});

test('pickers expose seven selected materials and two retained themes while saved legacy IDs still resolve',()=>{
 const groups=Atelier.selectionGroups(Themes.presets);assert.deepEqual(groups.map(g=>[g.id,g.themes.length]),[['materials',7],['national',2]]);
 const ids=groups.flatMap(g=>g.themes.map(p=>p.id));assert.equal(new Set(ids).size,9);assert.deepEqual(ids,visibleIds);assert.deepEqual(Atelier.materialIds,[...materialIds,'material-clab-throne','material-rtb-signal','material-grand-palace']);
 for(const preset of Themes.presets){assert.equal(Themes.resolve(preset.id).id,preset.id);assert.equal(ids.includes(preset.id),visibleIds.includes(preset.id));}
 for(const [n,id]of Atelier.mobileIds.entries()){const p=Themes.resolve(id);assert.equal(p.native,true);assert.equal(p.mobile,true);assert.equal(p.mobileStyle,['live','collection','focus','score'][n]);assert.equal(p.signature,undefined);assert.equal(p.layoutTheme,'native-studio');assert.ok(fs.existsSync(require('node:path').join(__dirname,'../public',p.studio)));}
 assert.equal(Atelier.selectionGroup('carbon-grid'),'compatibility');for(const id of materialIds)assert.equal(Atelier.selectionGroup(id),visibleIds.includes(id)?'materials':'compatibility');for(const id of ['national-stage','clab-gallery'])assert.equal(Atelier.selectionGroup(id),'national');
});

test('all collection headers use escaped live DOM text and validated auction dates without legacy frames',()=>{
 const Signature=require('../public/broadcast-signature-renderer'),Native=require('../public/broadcast-native-renderer'),Mobile=require('../public/broadcast-mobile-renderer');
 for(const preset of Atelier.presets){const channel={broadcastTheme:preset.id,shortName:'경매 <img src=x>',nationalRound:{date:'2026-11-30'},shippingDefaults:{deliverySchedule:{auctionDate:'2026-12-01'}}},before=structuredClone(channel),model={page:1,signature:preset.signature,mobile:preset.mobileStyle,channel,state:{page1HostsOn:false,page1ProgressOn:false,page1BannerOn:false,page1TickerOn:false},assets:[]},render=next=>(preset.throne?require('../public/broadcast-throne'):preset.mobile?Mobile:preset.signature?Signature:Native).render({...model,channel:next});const html=render(channel),{document}=parseHTML('<html><body>'+html+'</body></html>');
  assert.ok(document.body.textContent.includes(channel.shortName));assert.ok(document.body.textContent.includes('11.30 월요일'));assert.equal(document.querySelector('img[src=x],.atelier-stage-frame,.atelier-masthead,.broadcast-console'),null);assert.deepEqual(channel,before);
  for(const date of ['2026-02-30','<img>','not-a-date',''])assert.equal(Native.dateLabel({...channel,nationalRound:{date},shippingDefaults:{}}),'');
  assert.match(render({...channel,nationalRound:null}),/12\.1 화요일/);
 }
});

function picker(){
 const {document,window}=parseHTML(studio),calls=[],messages=[];let hold=null,failure=null;
 document.getElementById('control-frame').contentWindow={postMessage:(message,origin)=>messages.push({message,origin})};
 vm.runInNewContext(fs.readFileSync(require.resolve('../public/studio-theme.js'),'utf8'),{document,window,location:{origin:'http://test.invalid'},URLSearchParams,CreoBroadcastThemes:Themes,CreoBroadcastAtelierPresets:Atelier,CreoBroadcastPalette:Palette,CreoPlatform:{api:async(path,options)=>{calls.push({path,options});if(!options){if(hold)await hold;return {version:72};}if(failure)throw failure;const patch=JSON.parse(options.body).channel;return {channel:{theme:Palette.presets[3].theme,broadcastTheme:patch.broadcastTheme||'base'}};}}});
 const channel={id:'alpha',broadcastTheme:'national-stage',theme:Palette.presets[3].theme,broadcastProfile:'standard',broadcastDefaults:{notice:'기존 문구'},state:{layoutPlacements:{'p2-info':{x:70,width:28,height:19,rightEdge:98,autoWidth:false}}}};
 window.CreoStudioTheme.setChannel(channel);
 return {document,window,calls,messages,channel,select:id=>document.querySelector(`[data-style="${id}"]`),hold(value){hold=value},fail(error){failure=error}};
}

test('January channel and studio preview use the moon art and reset on channel switch without saving',()=>{
 const f=picker(),theme='material-clab-throne';
 const card=f.select(theme).closest('article'),header=f.document.getElementById('theme-name');
 const initial=card.querySelector('strong').textContent;
 f.window.CreoStudioTheme.setChannel({...f.channel,id:'clab-20270107',broadcastTheme:theme});
 assert.match(header.textContent,/새해 첫 입찰/);
 assert.match(card.querySelector('img').src,/clab-moon\/preview/);
 const links=[...card.querySelectorAll('a[href^="/auction-live.html"]')];
 assert.equal(links.length,3);
 for(const link of links){
  const params=new URL(link.href,'http://test.invalid').searchParams;
  assert.equal(params.get('edition'),'clab-20270107');
  assert.equal(params.has('channel'),false);
  assert.equal(Preview.data(theme,params).channel.id,'atelier-preview');
 }
 f.window.CreoStudioTheme.setChannel({...f.channel,id:'clab-1210',broadcastTheme:theme});
 assert.equal(card.querySelector('strong').textContent,initial);
 assert.ok(header.textContent.startsWith(initial));
 assert.match(card.querySelector('img').src,/clab-throne\/preview/);
 assert.ok(links.every(a=>!a.href.includes('edition=')));
 assert.deepEqual(f.calls,[]);
});

test('theme picker exposes only the selected seven choices and isolated scene previews with no save on preview',()=>{
 const f=picker();assert.equal(f.document.querySelectorAll('#theme-styles button').length,9);assert.deepEqual([...f.document.querySelectorAll('#theme-styles button')].map(button=>button.dataset.style),visibleIds);assert.equal(f.document.querySelectorAll('#theme-styles .theme-preview-links a[href^="/auction-live.html"]').length,(visibleIds.length-2)*3);assert.equal(f.document.querySelectorAll('#theme-styles .theme-preview-links a[href^="/broadcast-theme-gallery.html"]').length,visibleIds.length-2);assert.equal(f.document.querySelectorAll('#theme-styles img').length,visibleIds.length-2);assert.match(f.document.querySelector('.theme-gallery-link').textContent,/9개/);
 for(const link of f.document.querySelectorAll('.theme-preview-links a')){const url=new URL(link.href,'http://test.invalid');assert.equal(url.searchParams.has('channel'),false);if(url.pathname==='/auction-live.html'){assert.ok(Atelier.presets.some(p=>p.id===url.searchParams.get('previewTheme')));assert.match(url.searchParams.get('page'),/^[123]$/);}else{assert.ok(['/broadcast-theme-gallery.html','/broadcast-background.html'].includes(url.pathname));assert.ok(Atelier.presets.some(p=>p.id===url.searchParams.get('theme')));}assert.equal(link.target,'_blank');assert.equal(link.rel,'noopener');link.click();}
 assert.deepEqual(f.calls,[]);
 const image=f.document.querySelector('#theme-styles img');image.dispatchEvent(new f.window.Event('error'));assert.equal(image.isConnected,false,'a missing thumbnail does not replace the theme label or action');
});

test('studio preserves a retired saved theme without reintroducing its choice or writing channel data',()=>{
 const f=picker();f.window.CreoStudioTheme.setChannel({...f.channel,broadcastTheme:'carbon-grid'});
 assert.equal(f.document.querySelector('[data-theme-group="previous"]'),null);assert.equal(f.select('carbon-grid'),null);assert.ok(f.document.getElementById('theme-name').textContent.includes(Themes.resolve('carbon-grid').name));assert.deepEqual(f.calls,[]);assert.deepEqual(f.messages,[]);
 f.window.CreoStudioTheme.setChannel({...f.channel,broadcastTheme:materialIds[1]});assert.equal(f.select(materialIds[1]).getAttribute('aria-pressed'),'true');assert.deepEqual(f.calls,[]);
 assert.equal(f.document.getElementById('theme-palette-note').hidden,false);assert.match(f.document.getElementById('theme-name').textContent,/전용 색상$/);assert.equal(f.document.getElementById('theme-color').disabled,true);assert.equal(f.document.getElementById('theme-custom-apply').disabled,true);assert.ok([...f.document.querySelectorAll('#theme-options button')].every(b=>b.disabled));
 f.window.CreoStudioTheme.setChannel({...f.channel,broadcastTheme:'national-stage'});assert.equal(f.document.getElementById('theme-palette-note').hidden,true);assert.equal(f.document.getElementById('theme-color').disabled,false);assert.ok([...f.document.querySelectorAll('#theme-options button')].every(b=>!b.disabled));assert.deepEqual(f.calls,[]);
});

test('studio visual changes use catalog CAS, suppress double saves and preserve palette, layout and profile',async()=>{
 const f=picker(),before=structuredClone(f.channel);let release;f.hold(new Promise(resolve=>{release=resolve}));
 const first=f.select(materialIds[1]).onclick();await f.select(materialIds[1]).onclick();assert.equal(f.calls.length,1);assert.equal(f.select(materialIds[1]).disabled,true);release();await first;
 assert.deepEqual(f.calls.map(c=>c.path),['channels','channels/alpha']);assert.deepEqual(JSON.parse(f.calls[1].options.body),{channel:{broadcastTheme:materialIds[1]},expectedVersion:72});assert.equal(f.calls[1].options.method,'PUT');assert.deepEqual(f.channel,before);
 assert.equal(f.select(materialIds[1]).getAttribute('aria-pressed'),'true');assert.equal(f.messages.length,1);assert.equal(f.messages[0].origin,'http://test.invalid');assert.equal(f.messages[0].message.channelId,'alpha');assert.equal(f.messages[0].message.broadcastTheme,materialIds[1]);
});

test('channel manager builds the selected seven themes and matching gallery links before making a selection',()=>{
 const html=fs.readFileSync(require.resolve('../public/channel-manager.html'),'utf8'),{document}=parseHTML(html);let dirty=false,updates=0;
 const context=vm.createContext({document,URLSearchParams,$:id=>document.getElementById(id),CreoBroadcastThemes:Themes,CreoBroadcastAtelierPresets:Atelier,CreoBroadcastPalette:Palette,setDirty:value=>{dirty=value},updatePreview:()=>{updates++}});
 vm.runInContext(html.slice(html.indexOf('function setupThemePicker(){'),html.indexOf('function renderList(){')),context);context.setupThemePicker();
 assert.equal(document.querySelectorAll('[data-channel-theme]').length,visibleIds.length);assert.deepEqual([...document.querySelectorAll('[data-channel-theme]')].map(button=>button.dataset.channelTheme),visibleIds);assert.equal(dirty,false);assert.equal(updates,0);
 for(const card of document.querySelectorAll('#channel-theme-options .theme-choice')){const id=card.querySelector('button').dataset.channelTheme,link=card.querySelector('a[href^="/broadcast-theme-gallery.html"]');if(Themes.resolve(id).atelier){assert.ok(link);assert.equal(new URL(link.href,'http://test.invalid').searchParams.get('theme'),id);}else assert.equal(link,null);}
 for(const [key,value] of Object.entries(Palette.presets[3].theme))document.getElementById('theme-'+key).value=value;
 document.querySelector('[data-channel-theme="material-graphite-glass"]').onclick();assert.equal(document.getElementById('broadcast-style').value,'material-graphite-glass');assert.equal(dirty,true);assert.equal(updates,1);
 for(const [key,value] of Object.entries(Palette.presets[3].theme))assert.equal(document.getElementById('theme-'+key).value,value,'atelier selection preserves the existing palette');
 document.querySelector('[data-channel-theme="clab-gallery"]').onclick();assert.equal(document.getElementById('broadcast-style').value,'clab-gallery');for(const [key,value] of Object.entries(Palette.presets.find(p=>p.id==='graphite').theme))assert.equal(document.getElementById('theme-'+key).value,value,'retained legacy selection keeps its existing graphite palette behavior');assert.equal(document.querySelector('[data-channel-theme="pixel"]'),null);
});

test('a channel switch or CAS failure never applies the selected theme to a different round',async()=>{
 const f=picker();let release;f.hold(new Promise(resolve=>{release=resolve}));const save=f.select(materialIds[1]).onclick();f.window.CreoStudioTheme.setChannel({...f.channel,id:'beta'});release();await save;assert.equal(f.calls.length,1);assert.equal(f.messages.length,0);assert.equal(f.select('national-stage').getAttribute('aria-pressed'),'true');
 f.hold(null);f.fail(Object.assign(Error('conflict'),{status:409}));await f.select(materialIds[1]).onclick();assert.equal(f.messages.length,0);assert.equal(f.select('national-stage').getAttribute('aria-pressed'),'true');assert.match(f.document.getElementById('theme-message').textContent,/다른 설정/);
 f.fail(null);await f.select(materialIds[1]).onclick();assert.equal(f.messages[0].message.channelId,'beta');assert.equal(f.select(materialIds[1]).getAttribute('aria-pressed'),'true');
});

test('preview rendering cannot fetch production, including invalid IDs, explicit production channels or pulse callbacks',async()=>{
 const declarations=live.slice(live.indexOf('const params=new URLSearchParams(location.search)'),live.indexOf('let lastP2View='));
 const refresh=live.slice(live.indexOf('async function refreshFull('),live.indexOf('let pulseTimer'));
 for(const id of [...materialIds,'native-studio','royal-lacquer','rtb-optic','national-stage','unknown','']){
  let calls=0,rendered=null;const {document}=parseHTML('<html><body><div id="stage"></div><div id="error" hidden></div></body></html>');
  const context=vm.createContext({document,location:{search:'?previewTheme='+id+'&channel=production&page=2'},URLSearchParams,CreoBroadcastThemes:Themes,CreoBroadcastAtelierPreview:Preview,window:{CreoBroadcastAtelierPreview:Preview,addEventListener(){}},fetch:()=>{calls++;throw Error('forbidden')},renderIfChanged:data=>{rendered=data;}});
  vm.runInContext(declarations,context);vm.runInContext(refresh,context);await context.refreshFull();await context.pollPulse();await context.refreshFull();assert.equal(calls,0);
  assert.equal(vm.runInContext('channelId',context),'atelier-preview');
  if(Preview.supported(id)){assert.equal(rendered.channel.id,'atelier-preview');assert.ok(require('../public/broadcast-standby').view(rendered.state,rendered.items,'atelier-preview').item);}else{assert.equal(rendered,null);assert.equal(document.getElementById('error').hidden,false);}
 }
 assert.match(live,/if\(editorMode\|\|atelierPreviewRequested\)void refreshFull\(\)/);assert.match(live,/if\(!entryPreviewRequested&&!atelierPreviewRequested&&!document.hidden\)/);
 let entryCalls=0;const {document}=parseHTML('<html><body><div id="stage"></div><div id="error" hidden></div></body></html>');
 const entry=vm.createContext({document,location:{search:'?entryPreview=1&channel=production&page=2'},URLSearchParams,CreoBroadcastThemes:Themes,CreoBroadcastAtelierPreview:Preview,window:{addEventListener(){}},fetch:()=>{entryCalls++;throw Error('forbidden')},renderIfChanged:()=>{throw Error('entry preview requires the parent payload');}});
 vm.runInContext(declarations,entry);vm.runInContext(refresh,entry);await entry.refreshFull();await entry.pollPulse();assert.equal(entryCalls,0,'explicit refresh/pulse calls must also be isolated in entry preview');
});

test('renderer theme switch refreshes native components while preserving saved geometry and items',()=>{
 const assignment=live.split(/\r?\n/).find(line=>line.startsWith('window.CreoApplyBroadcastTheme=')),data={channel:{id:'alpha',broadcastTheme:'base',broadcastProfile:'standard'},state:{layoutPlacements:{'p2-info':{x:64,width:34,height:12,autoWidth:false,rightEdge:98}}},items:[{id:'original',soldPrice:500000}]};let rendered;
 let renders=0;const context=vm.createContext({window:{},document:{body:{dataset:{broadcastTheme:'native-studio',broadcastVariant:'royal-lacquer'}}},latestData:data,lastRevision:'old',theme(){},renderIfChanged:value=>{renders++;rendered=value}});vm.runInContext(assignment,context);context.window.CreoApplyBroadcastTheme(Palette.presets[3].theme,'royal-lacquer');assert.equal(rendered.channel.broadcastTheme,'royal-lacquer');assert.equal(rendered.state,data.state);assert.equal(rendered.items,data.items);assert.equal(rendered.channel.broadcastProfile,'standard');
 context.window.CreoApplyBroadcastTheme({...Palette.presets[3].theme},'royal-lacquer');assert.equal(renders,1,'layout-ready -> install -> pendingTheme must not become a render loop or reset pending placements');
 assert.match(live,/CreoBroadcastThemes\.frame\(visualChannel\)/);
});

test('theme dependencies load in order and shared styling remains mounted',()=>{
 for(const name of ['auction-live.html','broadcast-studio.html','channel-manager.html']){
  const html=fs.readFileSync(require.resolve('../public/'+name),'utf8');assert.ok(html.indexOf('src="broadcast-atelier-presets.js')<html.indexOf('src="broadcast-themes.js'));
  for(const [,attrs,code] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g))if(!attrs.includes('src='))assert.doesNotThrow(()=>new Function(code));
 }
 for(const file of ['broadcast-ui.css','broadcast-modern.css','broadcast-atelier.css','broadcast-atelier-heritage.css','broadcast-atelier-modern.css','broadcast-atelier-preview.js','broadcast-native.css','broadcast-native-renderer.js','broadcast-native-layout.js'])assert.ok(live.includes(file));
});

test('all collection IDs survive server saves and restart without modifying live data, saved boxes or another channel',async t=>{
 const {fixture}=require('../tools/national-settlement-fixture.cjs'),f=await fixture();t.after(()=>f.close());
 await f.request('PUT','/channels/national-cre/broadcast-state',{mode:'standby',page2NoteOn:false,layoutPlacements:{'p2-info':{x:58,y:4,width:36,height:24,fontScale:1.3,opacity:90,visible:true,autoWidth:false,rightEdge:98}}});
 const state=await f.repository.getRecord('national-cre','broadcast','state'),items=await f.repository.listRecords('national-cre','item'),vendors=await f.repository.listRecords('national-cre','vendor'),catalog=await f.repository.getCatalog(),source=catalog.channels.find(c=>c.id==='national-cre'),other=catalog.channels.find(c=>c.id==='creyon');
 assert.equal((await f.request('PUT','/channels/national-cre',{channel:{broadcastTheme:'royal-lacquer'}},false)).status,401);
 for(const preset of Atelier.presets){
  const version=(await f.repository.getCatalog()).version,result=await f.request('PUT','/channels/national-cre',{channel:{broadcastTheme:preset.id},expectedVersion:version});assert.equal(result.status,200,result.body);
  f.restart();const restored=(await f.repository.getCatalog()).channels;assert.equal(restored.find(c=>c.id==='national-cre').broadcastTheme,preset.id);assert.deepEqual({...restored.find(c=>c.id==='national-cre'),broadcastTheme:source.broadcastTheme,updatedAt:source.updatedAt},source);assert.deepEqual(restored.find(c=>c.id==='creyon'),other);
 }
 assert.deepEqual(await f.repository.getRecord('national-cre','broadcast','state'),state);assert.deepEqual(await f.repository.listRecords('national-cre','item'),items);assert.deepEqual(await f.repository.listRecords('national-cre','vendor'),vendors);
});
