'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const native=require('../public/broadcast-native-layout');
const legacy=require('../public/broadcast-text-layout');
const draft=require('../public/studio-layout-draft');

function element(slot){
 const props={};
 return {dataset:{layoutSlot:slot},props,style:{setProperty:(k,v)=>{props[k]=String(v);},removeProperty:k=>{delete props[k];}},querySelectorAll:()=>[]};
}
function stage(elements){
 return {querySelectorAll:s=>s==='[data-layout-slot]'?elements:[],querySelector:s=>elements.find(e=>s===`[data-layout-slot="${e.dataset.layoutSlot}"]`)};
}
const box={x:50,y:8,width:42,height:19,fontScale:1.4,opacity:65,visible:false,autoWidth:false,rightEdge:96};

test('RTB P2 ignores the initial resize notification of fitted bid panels and responds to later dimension changes',()=>{
 const slots=['p2-bidders','p2-buyer-amount'];
 const elements=slots.map(slot=>Object.assign(element(slot),{clientWidth:400,clientHeight:220}));
 const scene=stage(elements);let callback,scheduled=0;
 scene.ownerDocument={body:{dataset:{broadcastMaterial:'rtb-signal'}},defaultView:{
  ResizeObserver:class{constructor(fn){callback=fn;}observe(){}unobserve(){}disconnect(){}},
  requestAnimationFrame(){scheduled++;}
 }};
 native.apply(scene,{layoutPlacements:Object.fromEntries(slots.map(key=>[key,box]))},2);
 const notify=()=>callback(elements.map(target=>({target})));
 notify();assert.equal(scheduled,0);
 elements[0].clientWidth++;elements[1].clientHeight++;
 notify();notify();assert.equal(scheduled,1);
 native.release(scene);
});

test('material background opacity keeps live text and reference photos opaque',()=>{
 for(const slot of ['p2-info','p2-bidders','p2-parents','p2-progress','p2-ticker','p3-board','p1-host-1']){
  const el=element(slot);el.ownerDocument={body:{dataset:{broadcastMaterial:'oled-live'}}};
  native.paint(el,{...box,backgroundOpacity:20});
  assert.equal(el.props['--layout-opacity'],'1');assert.equal(el.props['--layout-background-opacity'],'0.2');
  native.paint(el,box);assert.equal(el.props['--layout-background-opacity'],'0.65','saved legacy alpha remains a background fallback');
 }
 for(const slot of ['p2-photo','p2-vendor-logo','p1-banner','p1-frame']){
  const el=element(slot);el.ownerDocument={body:{dataset:{broadcastMaterial:'oled-live'}}};native.paint(el,{...box,backgroundOpacity:20});
  assert.equal(el.props['--layout-opacity'],'0.65');assert.equal(el.props['--layout-background-opacity'],'1');
 }
});

test('native slots reuse saved positions, precise manual size, visibility and right-edge without legacy classes',()=>{
 const info=element('p2-info'),photo=element('p2-photo'),other=element('p1-host-1');
 const input={layoutPlacements:{'p2-info':{...box},'p2-photo':{...box,width:25},'p1-host-1':{...box}}},before=JSON.stringify(input);
 const result=native.apply(stage([info,photo,other]),input,2);
 assert.equal(JSON.stringify(input),before);
 assert.deepEqual(result,input.layoutPlacements);
 assert.equal(info.dataset.layoutCustom,'1');assert.equal(info.dataset.layoutHidden,'1');assert.equal(info.dataset.textAutoWidth,'0');
 assert.equal(info.props['--layout-x'],'50%');assert.equal(info.props['--layout-y'],'8%');
 assert.equal(info.props['--layout-width'],'42%');assert.equal(info.props['--layout-height'],'19%');
 assert.equal(info.props['--layout-font-scale'],'1.4');assert.equal(info.props['--layout-opacity'],'0.65');
 assert.equal(info.props['--text-anchor-right'],'96%');assert.equal(info.dataset.nativeLower,'0');
 assert.equal(photo.dataset.textAutoWidth,undefined);assert.equal(photo.props['--layout-width'],'25%');assert.equal(other.dataset.layoutCustom,undefined);
});

test('reset clears manual sizing and lower anchor, restores content-fit and respects shared ticker scale',()=>{
 const info=element('p2-info'),ticker=element('p2-ticker'),parents=element('p2-parents');
 native.paint(info,{...box,y:70});assert.equal(info.dataset.nativeLower,'1');
 native.paint(info,null);
 assert.equal(info.dataset.layoutCustom,undefined);assert.equal(info.dataset.layoutHidden,undefined);assert.equal(info.dataset.nativeLower,'0');
 assert.equal(info.dataset.textAutoWidth,'1');assert.equal(info.props['--layout-width'],undefined);assert.equal(info.props['--text-anchor-right'],'98%');
 native.apply(stage([ticker,parents]),{layoutPlacements:{'p1-ticker':{...box,fontScale:1.7},'p2-ticker':{...box,fontScale:1.1},'p2-info':box}},2);
 assert.equal(ticker.props['--layout-font-scale'],'1.7');assert.equal(parents.props['--p2-info-font-scale'],'1.4');
});

test('visible ticker bounds host and bid card content without moving or rewriting saved placement',()=>{
 for(const [page,slot]of [[1,'p1-host-1'],[2,'p2-bidders']]){
  const el=element(slot),state={layoutPlacements:{[slot]:{...box,y:78},['p'+page+'-ticker']:{...box,y:91,visible:true}}};
  const before=JSON.stringify(state);native.apply(stage([el]),state,page);
  assert.equal(el.props['--native-max-bottom'],'91%');assert.equal(el.props['--layout-y'],'78%');assert.equal(el.props['--layout-height'],'19%');assert.equal(JSON.stringify(state),before);
  state['page'+page+'TickerOn']=false;native.apply(stage([el]),state,page);assert.equal(el.props['--native-max-bottom'],'98%');
  state['page'+page+'TickerOn']=true;state.layoutPlacements['p'+page+'-ticker'].visible=false;native.apply(stage([el]),state,page);assert.equal(el.props['--native-max-bottom'],'98%');
  delete state.layoutPlacements['p'+page+'-ticker'];native.apply(stage([el]),state,page);assert.equal(el.props['--native-max-bottom'],'98%');
 }
});

test('legacy combined host placement resolves only rendered native hosts and preserves individual overrides',()=>{
 const a=element('p1-host-1'),b=element('p1-host-2'),legacyBox={x:10,y:70,width:60,height:12,fontScale:1.2,opacity:80,visible:true};
 const own={...box,x:64};const state={layoutPlacements:{'p1-hosts':legacyBox,'p1-host-1':own}};
 const result=native.apply(stage([a,b]),state,1);
 assert.equal(result['p1-host-1'],own);assert.equal(result['p1-host-2'].x,10);assert.equal(result['p1-host-2'].width,29.5);
 assert.equal(result['p1-host-2'].height,12);assert.equal(state.layoutPlacements['p1-host-2'],undefined);assert.equal(result['p1-host-3'],undefined);
 assert.doesNotThrow(()=>native.resolve(stage([]),state,1));
});

test('native editor adapter preserves right-anchored move/resize and delegates other themes unchanged',()=>{
 const api=native.adapter(legacy),value={...box,visible:true};
 assert.equal(api.supports('native-studio','p2-info'),true);assert.equal(api.supports('native-studio','p2-parents'),false);
 assert.equal(api.automatic('native-studio','p2-info',{}),true);assert.equal(api.automatic('native-studio','p2-info',value),false);
 const moved=api.move('native-studio','p2-info',value,2,1);assert.equal(moved.rightEdge,98);assert.equal(moved.x,50);assert.equal(moved.y,9);
 const resized=api.resize('native-studio','p2-info',moved,-10,4);assert.equal(resized.rightEdge,98);assert.equal(resized.width,52);assert.equal(resized.height,23);
 assert.equal(api.rightEdge({rightEdge:500},'native-studio'),120);
 for(const theme of ['national-stage','clab-boxing','pixel']){
  assert.equal(api.supports(theme,'p2-info'),legacy.supports(theme,'p2-info'));
  assert.deepEqual(api.resize(theme,'p2-info',value,2,3),legacy.resize(theme,'p2-info',value,2,3));
 }
 const el=element('p2-info');api.apply(el,'native-studio','p2-info',resized);assert.equal(el.props['--layout-width'],'52%');
 const legacyElement=element('p2-info');api.apply(legacyElement,'pixel','p2-info',value);assert.equal(legacyElement.dataset.nativeLayout,undefined);
});

test('measured native names refit on wider boxes without mutating notes or original content',()=>{
 let width=300,scale=1;
 const name={dataset:{nativeFit:'width'},textContent:'느티나무 크레스티드 브리딩 스튜디오',clientHeight:80,get clientWidth(){return width;},get scrollWidth(){return Math.ceil(900*scale);},style:{setProperty(k,v){assert.equal(k,'--native-fit-scale');scale=Number(v);}}};
 const note=element('');note.textContent='부모 정보 확인 완료 · 이 비고는 줄바꿈합니다.';
 native.fitAll({querySelectorAll:s=>s==='[data-native-fit]'?[name]:[name,note]});
 assert.ok(scale<.34&&scale>.32);assert.ok(name.scrollWidth<=width+1);assert.deepEqual(note.props,{});
 const original=name.textContent;width=1000;native.fit(name);assert.equal(scale,1);assert.equal(name.textContent,original);
 width=0;native.fit(name);assert.equal(scale,1);
});

test('right-aligned glyphs fit even when left overflow does not increase scrollWidth',()=>{
 let scale=1,width=127;
 const text={dataset:{nativeFit:'box'},clientHeight:40,get clientWidth(){return width;},get scrollWidth(){return width;},get scrollHeight(){return 36;},style:{setProperty(key,value){scale=Number(value);}},ownerDocument:{createRange(){return{selectNodeContents(){},getBoundingClientRect(){return{width:154*scale,height:36*scale}}}}}};
 native.fit(text);assert.ok(scale<.84&&scale>.8);assert.ok(154*scale<=width+1);
 width=200;native.fit(text);assert.equal(scale,1);
});

test('the rotating count and price use the same type size throughout a 3D turn',()=>{
 let scale=1,projection=1,width=510;
 const rail={dataset:{nativeFit:'rail'},clientHeight:64,get clientWidth(){return width;},
  get scrollWidth(){return Math.max(width,Math.ceil(540*scale));},get scrollHeight(){return 64;},
  style:{setProperty(_,v){scale=Number(v);}},
  ownerDocument:{createRange(){return {selectNodeContents(){},getBoundingClientRect(){return {width:540*scale*projection,height:64*projection};}};}}};
 const before=native.fit(rail);
 assert.ok(before>.94&&before<.95);
 for(projection of [.2,.73,1.09,1.27,1])assert.equal(native.fit(rail),before);
 width=560;assert.equal(native.fit(rail),1);
});

test('font fitting remeasures a grid track that shrinks while its text scales',()=>{
 let scale=1;
 const text={dataset:{nativeFit:'box'},clientHeight:100,get clientWidth(){return Math.round(Math.max(347,455*scale));},get scrollWidth(){return Math.max(this.clientWidth,Math.ceil(599*scale));},get scrollHeight(){return 90;},style:{setProperty(key,value){scale=Number(value);}},ownerDocument:{createRange(){return{selectNodeContents(){},getBoundingClientRect(){return{width:599*scale,height:90*scale}}}}}};
 native.fit(text);
 assert.ok(scale>.57&&scale<.59,'uses final 347px track, not initial 455px track');
 assert.ok(text.scrollWidth<=text.clientWidth+1);assert.ok(599*scale<=text.clientWidth+1);
});

test('automatic item information keeps readable type, while explicit manual height still fits',()=>{
 let scale=1;
 const child={clientWidth:500,scrollWidth:500,getBoundingClientRect:()=>({left:0,right:500,bottom:200*scale})};
 const info={dataset:{nativeInfoFit:'1',contentFlow:'manual',textAutoWidth:'0',layoutCustom:'1'},style:{setProperty(key,value){if(key==='--mat-info-fit')scale=Number(value);}},children:[child],getBoundingClientRect:()=>({left:0,right:500,width:500,height:100,bottom:100}),matches:s=>s==='[data-native-info-fit]',querySelectorAll:()=>[]};
 native.fitAll(info);assert.ok(scale>.49&&scale<.51);
 info.dataset.contentFlow='auto';native.fitAll(info);assert.equal(scale,1,'moving the default box must not shrink all its content');
});
test('a shallow manual material slot grows before its copy becomes unreadable and recovers on the next lot',()=>{
 let scale=1,content=340;
 const child={clientWidth:480,scrollWidth:480,getBoundingClientRect:()=>({left:0,right:480,bottom:content*scale})};
 const info={dataset:{nativeInfoFit:'1',contentFlow:'manual',contentFitMin:'.875',textAutoWidth:'0',layoutCustom:'1'},style:{setProperty(key,value){if(key==='--mat-info-fit')scale=Number(value);},getPropertyValue:()=>1},children:[child],getBoundingClientRect:()=>({left:0,right:480,width:480,height:200,bottom:200}),matches:s=>s==='[data-native-info-fit]',querySelectorAll:()=>[]};
 native.fitAll(info);assert.equal(scale,.875);assert.equal(info.dataset.contentGrow,'1');
 native.fitAll(info);assert.equal(scale,.875);assert.equal(info.dataset.contentGrow,'1');
 content=215;native.fitAll(info);assert.ok(scale>.92&&scale<.94);assert.equal(info.dataset.contentGrow,undefined);
 content=80;native.fitAll(info);assert.equal(scale,1);assert.equal(info.dataset.contentGrow,undefined);
});

test('editor paint switches information flow on resize and restores it on size reset without rerendering',()=>{
 const info=element('p2-info');Object.assign(info.dataset,{contentFlow:'auto',contentDefaultWidth:'27',contentDefaultHeight:'18'});
 native.paint(info,{...box,width:27,height:18,x:66,y:35});assert.equal(info.dataset.contentFlow,'auto');
 native.paint(info,{...box,width:30,height:18});assert.equal(info.dataset.contentFlow,'manual');
 native.paint(info,{...box,width:27,height:24});assert.equal(info.dataset.contentFlow,'manual');
 native.paint(info,{...box,width:27.005,height:18.005});assert.equal(info.dataset.contentFlow,'auto');
 native.paint(info,{...box,width:30,height:24,autoWidth:true});assert.equal(info.dataset.contentFlow,'auto');
 native.paint(info,{...box,width:30,height:24});native.paint(info,null);assert.equal(info.dataset.contentFlow,'auto');
});

test('editor logo moves and resizes suspend automatic docking until the full default rectangle is restored',()=>{
 const logo=element('p2-vendor-logo'),defaults={x:87,y:35,width:11,height:20};Object.assign(logo.dataset,{contentDock:'auto',contentDefaultX:'87',contentDefaultY:'35',contentDefaultWidth:'11',contentDefaultHeight:'20'});
 native.paint(logo,{...box,...defaults,opacity:40});assert.equal(logo.dataset.contentDock,'auto','opacity alone does not undock');
 for(const key of ['x','y','width','height']){native.paint(logo,{...box,...defaults,[key]:defaults[key]+2});assert.equal(logo.dataset.contentDock,'manual',key);}
 native.paint(logo,{...box,...defaults,x:87.005});assert.equal(logo.dataset.contentDock,'auto');
 native.paint(logo,{...box,...defaults,x:50});native.paint(logo,null);assert.equal(logo.dataset.contentDock,'auto');
});

test('two-line native caption fitting also respects the saved height and resets after expansion',()=>{
 let height=45,scale=1;
 const role={dataset:{nativeFit:'box'},clientWidth:250,get clientHeight(){return height;},get scrollWidth(){return 240;},get scrollHeight(){return Math.ceil(120*scale);},style:{setProperty(k,v){scale=Number(v);}}};
 native.fit(role);assert.ok(role.scrollHeight<=height+1);assert.ok(scale<.39);
 height=150;native.fit(role);assert.equal(scale,1);
});

test('auto-height native name is limited by its caption content box, not its overflowing own height',()=>{
 let scale=1,height=100;
 const bounds={clientWidth:500,get clientHeight(){return height;}};
 const name={dataset:{nativeFit:'box'},clientWidth:250,get clientHeight(){return Math.ceil(220*scale);},get scrollWidth(){return 240;},get scrollHeight(){return Math.ceil(220*scale);},closest:s=>s==='[data-layout-slot]'?bounds:null,ownerDocument:{defaultView:{getComputedStyle:()=>({paddingTop:'12px',paddingBottom:'18px',paddingLeft:'20px',paddingRight:'20px'})}},style:{setProperty(k,v){scale=Number(v);}}};
 native.fit(name);assert.ok(name.scrollHeight<=71);assert.ok(scale<.33);
 height=300;native.fit(name);assert.equal(scale,1);
});

test('native layout dimensions survive local draft refresh and stale save acknowledgement',()=>{
 const model=draft.create(),api=native.adapter(legacy),saved={'p2-info':{...box,visible:true}};
 model.receive(saved);const moved=api.move('native-studio','p2-info',saved['p2-info'],3,2);model.change('p2-info',moved);
 const first=model.snapshot();const resized=api.resize('native-studio','p2-info',moved,-6,5);model.change('p2-info',resized);
 model.receive(saved);model.saved(first.values,first);
 const el=element('p2-info');native.apply(stage([el]),{layoutPlacements:model.values()},2);
 assert.equal(el.props['--layout-width'],'48%');assert.equal(el.props['--layout-height'],'24%');assert.equal(el.props['--text-anchor-right'],'99%');
 assert.equal(model.dirty(),true);assert.equal(el.dataset.textAutoWidth,'0');
});
