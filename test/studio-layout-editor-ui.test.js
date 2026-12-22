'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
const html=fs.readFileSync(require.resolve('../public/platform-layout-editor.html'),'utf8'),script=fs.readFileSync(require.resolve('../public/studio-layout-editor.js'),'utf8');
const placements={x:10,y:20,width:30,height:10,fontScale:1,opacity:100,visible:true};
function setup({page=1,slot='p1-host-1',theme='national',initial=placements,rect={left:192,top:216,width:576,height:108,right:768}}={}){
 const {document,window}=parseHTML(html),preview=parseHTML(`<html><head></head><body data-broadcast-theme="${theme}"><div data-layout-slot="${slot}"></div></body></html>`).document,messages=[],writes=[];
 let failure=false,hold=null;
 const frame=document.getElementById('frame'),settings=document.getElementById('settings-frame');frame.contentDocument=preview;frame.contentWindow={};settings.contentWindow={postMessage:data=>messages.push(JSON.parse(JSON.stringify(data)))};
 Object.defineProperties(preview.documentElement,{clientWidth:{value:1920},clientHeight:{value:1080}});
 preview.querySelector('[data-layout-slot]').getBoundingClientRect=()=>rect;
 for(const id of ['slot','p2-scene'])Object.defineProperty(document.getElementById(id),'value',{writable:true,value:id==='slot'?'':'item'});
 Object.defineProperties(document.getElementById('canvas-surface'),{clientWidth:{value:640},clientHeight:{value:360}});
 window.frameElement=null;window.parent={postMessage:data=>messages.push(JSON.parse(JSON.stringify(data)))};
 vm.runInNewContext(script,{document,window,location:{search:`?channel=national-cre&page=${page}`,origin:'http://test.invalid'},URLSearchParams,Option:function(text,value){const option=document.createElement('option');option.textContent=text;option.value=value;return option},requestAnimationFrame:f=>f(),setTimeout:()=>1,clearTimeout(){},matchMedia:()=>({matches:false}),ResizeObserver:class{observe(){}},CreoLayoutDraft:require('../public/studio-layout-draft'),CreoBroadcastTextLayout:require('../public/broadcast-text-layout'),CreoBroadcastNativeLayout:require('../public/broadcast-native-layout'),CreoPlatform:{api:async(path,options)=>{const body=JSON.parse(options.body);writes.push([path,body]);if(hold)await hold;if(failure)throw Object.assign(Error('연결 끊김'),{status:503});return {state:{layoutPlacements:body.layoutPlacements}}}}});
 const message=(source,data,origin='http://test.invalid')=>window.dispatchEvent(Object.assign(new window.Event('message'),{origin,source,data}));
 const ready=(values={[slot]:initial})=>message(frame.contentWindow,{type:'creo-layout-ready',page,placements:values});ready();
 return {document,window,preview,messages,writes,ready,change(x){const field=document.getElementById('x');field.value=String(x);field.oninput()},settingsMessage(data,origin){message(settings.contentWindow,data,origin)},settingsSaved(){message(settings.contentWindow,{type:'creo-broadcast-settings-saved',page:1})},fail(value=true){failure=value},hold(value){hold=value}};
}
test('saving content refreshes the preview without publishing an unsaved placement or reset',()=>{
 const f=setup();f.change(25);assert.equal(f.messages.at(-1).dirty,true);f.settingsSaved();assert.deepEqual(f.writes,[]);f.ready();assert.equal(f.document.getElementById('x').value,'25.0');assert.equal(f.messages.at(-1).dirty,true);
 f.document.getElementById('reset').onclick();f.settingsSaved();f.ready();assert.equal(f.messages.at(-1).dirty,true);assert.deepEqual(f.writes,[]);
});

test('Grand Palace P2 keeps live shortcuts and preview refresh across theme switches without RTB finishes',()=>{
 const f=setup({page:2,slot:'p2-buyer-amount',theme:'native-studio'});
 const field=name=>f.document.querySelector('[data-display="'+name+'"]');
 for(const select of f.document.querySelectorAll('select[data-display]'))Object.defineProperty(select,'value',{writable:true,value:''});
 const frame=f.document.getElementById('frame').contentWindow,updates=[];
 frame.postMessage=message=>updates.push(message);
 const variant=id=>{f.preview.body.dataset.broadcastVariant=id;f.ready();};
 variant('material-grand-palace');
 f.settingsMessage({type:'creo-settings-draft',channelId:'national-cre',page:2,display:{page2ParentsOn:false,page2ParentRole:'all',rtbFinish:'mono'}});
 assert.equal(f.document.getElementById('rtb-quick').hidden,false);
 assert.equal(f.document.getElementById('example-option').hidden,false);
 assert.equal(field('rtbFinish').hidden,true);
 assert.equal(field('rtbFinish').disabled,true);
 assert.equal(field('page2ClosingOn').closest('label').hidden,false);
 assert.equal(field('page2ClosingOn').getAttribute('aria-keyshortcuts'),'Alt+9');
 assert.equal(f.document.querySelector('#p2-scene option[value="closing"]').hidden,false);
 f.window.CreoP2Shortcut({code:'Digit9',altKey:true,preventDefault(){}});
 assert.deepEqual(f.messages.at(-1),{type:'creo-rtb-toggle',channelId:'national-cre',name:'page2ClosingOn',value:false});
 assert.equal(f.document.getElementById('ranking-shortcut').textContent,'업체 순위');
 assert.equal(field('page2BuyerAmountOn').closest('label').title,'실시간 업체 순위 표시 전환 (Alt+2)');
 assert.equal(f.document.querySelector('#slot [value="p2-buyer-amount"]').textContent,'실시간 업체 순위');
 for(const [num,name,value] of [[1,'page2BidTermsOn',false],[2,'page2BuyerAmountOn',false],[3,'page2ParentsOn',true],[4,'page2ParentRole','sire'],[5,'page2ParentRole','dam'],[6,'page2ParentRole','sibling'],[0,'page2ParentRole','all']]){
  assert.equal(field(name).disabled,false);
  f.window.CreoP2Shortcut({code:'Digit'+num,altKey:true,preventDefault(){}});
  assert.deepEqual(f.messages.at(-1),{type:'creo-rtb-toggle',channelId:'national-cre',name,value});
 }
 f.settingsMessage({type:'creo-broadcast-settings-saved',channelId:'national-cre',page:2,rtbDisplay:{page2BuyerAmountOn:false}});
 assert.equal(updates.at(-1).type,'creo-rtb-display');
 assert.equal(updates.at(-1).patch.page2BuyerAmountOn,false);
 variant('material-rtb-signal');
 assert.equal(field('page2ClosingOn').disabled,true);
 assert.equal(f.document.querySelector('#p2-scene option[value="closing"]').hidden,true);
 const writes=f.messages.length;
 f.window.CreoP2Shortcut({code:'Digit9',altKey:true,preventDefault(){assert.fail('reserved outside gala');}});
 assert.equal(f.messages.length,writes);
 assert.equal(f.document.getElementById('ranking-shortcut').textContent,'누적 순위');
 assert.equal(f.document.querySelector('#slot [value="p2-buyer-amount"]').textContent,'낙찰자별 누적 낙찰액');
 assert.equal(field('rtbFinish').hidden,false);assert.equal(field('rtbFinish').disabled,false);
 assert.equal(field('rtbFinish').value,'mono');
 variant('national-stage');
 assert.equal(field('page2ParentsOn').disabled,false);assert.equal(field('page2BidTermsOn').disabled,true);
});

test('reset previews RTB anchors and automatic sizing before save while deleting only the override',async()=>{
 const layout=require('../public/broadcast-material-layout'),variant='material-rtb-signal';
 for(const slot of ['p2-info','p2-bidders']){
  const defaults=layout.defaults(variant)[slot];
  const f=setup({page:2,slot,theme:'native-studio',initial:{...defaults,autoWidth:false,x:8,rightEdge:80,y:24}});
  f.document.getElementById('frame').contentWindow.CreoBroadcastMaterialLayout=layout;
  f.preview.body.dataset.broadcastVariant=variant;f.ready();
  f.document.getElementById('reset').onclick();
  const el=f.preview.querySelector('[data-layout-slot]');
  assert.equal(el.style.getPropertyValue('--layout-y'),defaults.y+'%');
  assert.equal(f.document.getElementById('x').value,(defaults.rightEdge??defaults.x).toFixed(1));
  assert.equal(el.dataset.textAutoWidth,'1');
  assert.equal(f.document.getElementById('auto-width').checked,true);
  await f.document.getElementById('save').onclick();
  assert.equal(f.writes.at(-1)[1].layoutPlacements[slot],undefined);
 }
});
test('selection grips outside a manual item panel do not shrink the preview text',()=>{
 const native=require('../public/broadcast-native-layout');
 const {document}=parseHTML('<div data-native-info-fit="1" data-content-flow="manual" data-text-auto-width="0" data-layout-custom="1" data-content-fit-min=".875"><p></p><span class="creo-layout-handle"></span></div>');
 const info=document.querySelector('div');
 info.getBoundingClientRect=()=>({left:0,right:500,bottom:160,width:500,height:160});
 info.querySelector('p').getBoundingClientRect=()=>({left:8,right:480,bottom:140});
 Object.defineProperties(info.querySelector('p'),{scrollWidth:{value:472},clientWidth:{value:472}});
 info.querySelector('span').getBoundingClientRect=()=>({left:-10,right:10,bottom:170});
 native.fitAll(info);
 assert.equal(String(info.style.getPropertyValue('--mat-info-fit')),'1');
 assert.equal(info.dataset.contentGrow,undefined);
});

test('material slider saves background transparency without reducing glyph or photo opacity',async()=>{
 const f=setup({page:2,slot:'p2-info',theme:'native-studio'});
 f.preview.body.dataset.broadcastMaterial='oled-live';f.ready();
 assert.equal(f.document.getElementById('opacity-label').textContent,'배경 투명도');
 const slider=f.document.getElementById('opacity');slider.value='70';slider.oninput();
 const el=f.preview.querySelector('[data-layout-slot]');
 assert.equal(el.style.getPropertyValue('--layout-opacity'),'1');
 assert.equal(el.style.getPropertyValue('--layout-background-opacity'),'0.3');
 await f.document.getElementById('save').onclick();
 assert.equal(f.writes.at(-1)[1].layoutPlacements['p2-info'].backgroundOpacity,30);
 assert.equal(f.writes.at(-1)[1].layoutPlacements['p2-info'].opacity,100);
});
test('throne P2 edits each pricing and ranking panel with its own sizing, label and background transparency',async()=>{
 const variant='material-clab-throne';
 for(const [slot,label] of Object.entries({'p2-bid-terms':'시작가·입찰단위','p2-bidders':'실시간 입찰','p2-buyer-amount':'누적 낙찰액','p2-buyer-count':'최다 낙찰자'})){
  const f=setup({slot,page:2,theme:'native-studio',initial:{...placements,autoWidth:true,backgroundOpacity:90}});
  Object.assign(f.preview.body.dataset,{broadcastVariant:variant,broadcastMaterial:'clab-throne'});f.ready();
  const field=id=>f.document.getElementById(id),el=f.preview.querySelector('[data-layout-slot]');
  assert.equal(field('slot').querySelector('[value="'+slot+'"]').textContent,label);
  assert.equal(el.getAttribute('aria-label'),label+' 위치 조절');
  assert.equal(field('auto-width-field').hidden,false);
  assert.equal(field('auto-width').checked,true);
  assert.equal(field('opacity-label').textContent,'배경 투명도');
  assert.equal(field('opacity-value').textContent,'10%');
  f.change(18);
  for(const [id,value] of [['width',21],['font',1.15],['opacity',47]]){
   field(id).value=String(value);field(id).oninput();
  }
  assert.equal(el.dataset.textAutoWidth,'0');
  assert.equal(el.style.getPropertyValue('--layout-background-opacity'),'0.53');
  assert.equal(el.style.getPropertyValue('--layout-opacity'),'1');
  await field('save').onclick();
  const request=f.writes.at(-1)[1],saved=request.layoutPlacements[slot];
  assert.equal(request.layoutThemeId,variant);
  assert.deepEqual([saved.x,saved.width,saved.fontScale,saved.autoWidth,saved.backgroundOpacity],[18,21,1.15,false,53]);
  f.preview.body.dataset.broadcastVariant='material-rtb-signal';f.ready();
  if(slot!=='p2-bidders')assert.equal(field('auto-width-field').hidden,true);
  if(slot==='p2-buyer-amount')assert.equal(field('slot').querySelector('[value="'+slot+'"]').textContent,'낙찰자별 누적 낙찰액');
 }
});
test('layout failure retains input and error for retry; duplicate saves are suppressed and later edits stay dirty',async()=>{
 const f=setup();f.change(25);f.fail();await f.document.getElementById('save').onclick();assert.equal(f.document.getElementById('save-error').hidden,false);assert.equal(f.document.getElementById('x').value,'25.0');assert.equal(f.messages.at(-1).dirty,true);
 f.fail(false);let finish;f.hold(new Promise(resolve=>{finish=resolve}));const pending=f.document.getElementById('save').onclick();await f.document.getElementById('save').onclick();assert.equal(f.writes.length,2);assert.deepEqual(f.writes[1],f.writes[0]);assert.equal(f.messages.at(-1).saving,true);
 f.change(35);finish();await pending;assert.equal(f.messages.at(-1).dirty,true);assert.equal(f.document.getElementById('x').value,'35.0');assert.equal(f.document.getElementById('save-error').hidden,true);
 await f.document.getElementById('save').onclick();assert.equal(f.messages.at(-1).dirty,false);assert.equal(f.writes.at(-1)[1].layoutPlacements['p1-host-1'].x,35);
});
test('standalone dirty layout guards browser navigation; the explicit studio host owns its own guard',()=>{
 const f=setup();f.change(25);const event=new f.window.Event('beforeunload',{cancelable:true});f.window.dispatchEvent(event);assert.equal(event.defaultPrevented,true);
 f.window.frameElement={dataset:{layoutDraftHost:'1'}};const hosted=new f.window.Event('beforeunload',{cancelable:true});f.window.dispatchEvent(hosted);assert.equal(hosted.defaultPrevented,false);
});

test('successful save reloads the preview snapshot so timed captions cannot replay old placements',async()=>{
 const f=setup(),frame=f.document.getElementById('frame');let reloads=0;
 Object.defineProperty(frame,'src',{set(){reloads++},configurable:true});
 f.change(25);f.fail();await f.document.getElementById('save').onclick();assert.equal(reloads,0);
 f.fail(false);await f.document.getElementById('save').onclick();assert.equal(reloads,1);
 assert.equal(f.document.getElementById('save').disabled,true);
 assert.equal(f.document.getElementById('save-status').textContent,'불러오는 중…');
 f.ready({'p1-host-1':{...placements,x:25}});
 assert.equal(f.document.getElementById('x').value,'25.0');
 f.ready({'p1-host-1':{...placements,x:25}});
 assert.equal(f.document.getElementById('x').value,'25.0');assert.equal(f.messages.at(-1).dirty,false);
});

test('P2 numeric size edits unlock automatic sizing and retain measured other dimension and right anchor',async()=>{
 for(const dimension of ['width','height']){
  const f=setup({page:2,slot:'p2-info',theme:'national-stage',initial:{...placements,width:70,height:40,rightEdge:95,autoWidth:true}});
  const field=f.document.getElementById(dimension);
  assert.equal(field.disabled,false);assert.equal(f.document.getElementById('auto-width').checked,true);
  field.value='25';field.oninput();
  assert.equal(f.document.getElementById('auto-width').checked,false);
  await f.document.getElementById('save').onclick();
  const saved=f.writes[0][1].layoutPlacements['p2-info'];
  assert.equal(saved.autoWidth,false);assert.equal(saved[dimension],25);assert.equal(saved.rightEdge,95);
  assert.equal(saved[dimension==='width'?'height':'width'],dimension==='width'?10:30);
  f.ready({'p2-info':saved});assert.equal(f.document.getElementById(dimension).value,'25.0');
 }
});

test('native P2 editor changes exact size, keeps right edge and resets without legacy DOM classes',async()=>{
 const f=setup({page:2,slot:'p2-info',theme:'native-studio',initial:{...placements,width:70,height:40,rightEdge:95,autoWidth:true}});
 const el=f.preview.querySelector('[data-layout-slot]');
 assert.equal(el.classList.contains('item-copy'),false);assert.equal(el.dataset.nativeLayout,'1');
 assert.equal(f.document.getElementById('x-label').textContent,'오른쪽 기준');assert.equal(f.document.getElementById('auto-width-field').hidden,false);
 const width=f.document.getElementById('width');width.value='25';width.oninput();
 assert.equal(el.dataset.textAutoWidth,'0');assert.equal(el.style.getPropertyValue('--layout-width'),'25%');
 f.change(97);assert.equal(el.style.getPropertyValue('--text-anchor-right'),'97%');
 await f.document.getElementById('save').onclick();
 const saved=f.writes[0][1].layoutPlacements['p2-info'];assert.equal(saved.width,25);assert.equal(saved.height,10);assert.equal(saved.rightEdge,97);assert.equal(saved.autoWidth,false);
 f.ready({'p2-info':saved});f.document.getElementById('reset').onclick();
 assert.equal(el.dataset.layoutCustom,undefined);assert.equal(el.dataset.textAutoWidth,'1');assert.equal(el.style.getPropertyValue('--layout-width'),undefined);
});

test('P2 vendor logo is an independent movable image layer with exact dimensions and no font control',async()=>{
 for(const theme of ['national-stage','clab-gallery','native-studio']){
  const f=setup({page:2,slot:'p2-vendor-logo',theme,initial:{x:90,y:42,width:9,height:16,fontScale:1,opacity:100,visible:true}});
  assert.equal(f.document.getElementById('slot').querySelector('[value="p2-vendor-logo"]').textContent,'업체 로고');
  assert.equal(f.document.getElementById('font').disabled,true);assert.equal(f.document.getElementById('auto-width-field').hidden,true);
  assert.equal(f.document.getElementById('x-label').textContent,'가로 X');
  for(const [name,value] of [['x',81],['y',38],['width',12],['height',20],['opacity',60]]){
   const input=f.document.getElementById(name);assert.equal(input.disabled,false);input.value=String(value);input.oninput();
  }
  await f.document.getElementById('save').onclick();
  const saved=f.writes[0][1].layoutPlacements['p2-vendor-logo'];
  assert.deepEqual(saved,{x:81,y:38,width:12,height:20,fontScale:1,opacity:60,visible:true});
  f.ready({'p2-vendor-logo':saved});assert.equal(f.document.getElementById('x').value,'81.0');assert.equal(f.document.getElementById('width').value,'12.0');
  f.document.getElementById('reset').onclick();assert.equal(f.preview.querySelector('[data-layout-slot]').dataset.layoutCustom,undefined);
 }
});

test('typing a decimal right anchor keeps the focused field intact in native and legacy editors',async()=>{
 for(const theme of ['native-studio','national-stage']){
  const f=setup({page:2,slot:'p2-info',theme,initial:{...placements,rightEdge:95,autoWidth:false}}),field=f.document.getElementById('x');
  Object.defineProperty(f.document,'activeElement',{configurable:true,get:()=>field});
  for(const value of ['9','97','97.','97.5']){field.value=value;field.oninput();assert.equal(field.value,value,theme);}
  await f.document.getElementById('save').onclick();assert.equal(f.writes[0][1].layoutPlacements['p2-info'].rightEdge,97.5);
 }
});

test('native lower captions preserve measured top on numeric resize, auto toggle and handle resize',async()=>{
 for(const action of ['number','toggle','handle']){
  const f=setup({page:2,slot:'p2-info',theme:'native-studio',initial:{...placements,y:70,width:70,height:20,rightEdge:95,autoWidth:true},rect:{left:1248,top:820.8,width:576,height:151.2,right:1824}});
  const el=f.preview.querySelector('[data-layout-slot]');assert.equal(el.dataset.nativeLower,'1');assert.equal(el.classList.contains('is-lower-caption'),false);
  if(action==='number'){const width=f.document.getElementById('width');width.value='35';width.oninput();}
  if(action==='toggle'){const field=f.document.getElementById('auto-width');field.checked=false;field.onchange();}
  if(action==='handle'){
   const handle=el.querySelector('.creo-layout-handle');handle.setPointerCapture=()=>{};
   handle.onpointerdown({button:0,pointerId:1,clientX:500,clientY:500,currentTarget:handle,preventDefault(){},stopPropagation(){}});
   f.preview.onpointermove({pointerId:1,clientX:404,clientY:500});f.preview.onpointerup();
  }
  await f.document.getElementById('save').onclick();const saved=f.writes[0][1].layoutPlacements['p2-info'];
  assert.ok(Math.abs(saved.y-76)<.001,action);assert.ok(Math.abs(saved.height-14)<.001,action);assert.equal(saved.rightEdge,95);assert.equal(saved.autoWidth,false);
  if(action!=='toggle')assert.equal(saved.width,35);
 }
});
test('settings drafts join layout navigation protection with channel/source/page validation and relay authentication',()=>{
 const f=setup(),draft={type:'creo-settings-draft',channelId:'national-cre',page:1,dirty:true,saving:false};
 f.settingsMessage({...draft,channelId:'other'});f.settingsMessage({...draft,page:2});f.settingsMessage(draft,'https://foreign.invalid');assert.equal(f.messages.at(-1).dirty,false);
 f.settingsMessage(draft);assert.equal(f.messages.at(-1).dirty,true);assert.equal(f.document.getElementById('save-status').textContent,'저장된 배치');assert.equal(f.document.getElementById('save').disabled,true);
 const event=new f.window.Event('beforeunload',{cancelable:true});f.window.dispatchEvent(event);assert.equal(event.defaultPrevented,true);
 f.settingsMessage({...draft,saving:true});assert.equal(f.messages.at(-1).saving,true);
 f.settingsMessage({type:'creo-admin-required'});assert.equal(f.messages.at(-1).type,'creo-admin-required');
 f.settingsMessage({...draft,dirty:false});assert.equal(f.messages.at(-1).dirty,false);f.change(28);f.settingsMessage({...draft,dirty:false});assert.equal(f.messages.at(-1).dirty,true);
});
test('banner selection covers the editor only after opening and restores keyboard focus on close',()=>{
 const f=setup(),button=f.document.getElementById('banners'),frame=f.document.getElementById('settings-frame');let focused=0;button.focus=()=>{focused++};
 button.onclick();assert.deepEqual(f.messages.at(-1),{type:'creo-open-assets',filter:'banner'});assert.equal(frame.classList.contains('assets-open'),false);
 f.settingsMessage({type:'creo-asset-manager',open:true},'https://foreign.invalid');assert.equal(frame.classList.contains('assets-open'),false);
 f.settingsMessage({type:'creo-asset-manager',open:true});assert.equal(frame.classList.contains('assets-open'),true);assert.equal(f.document.querySelector('.workspace').inert,true);
 f.settingsMessage({type:'creo-asset-manager',open:false});assert.equal(frame.classList.contains('assets-open'),false);assert.equal(f.document.querySelector('.workspace').inert,false);assert.equal(focused,1);
 f.settingsMessage({type:'creo-asset-manager',open:false});assert.equal(focused,1);
});
