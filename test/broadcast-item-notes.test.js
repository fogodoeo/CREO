'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const notes=require('../public/broadcast-item-notes'),contract=require('../public/auction-contract'),textLayout=require('../public/broadcast-text-layout');

test('national descriptions include saved morphs without inventing genetics or repeating entered notes',()=>{
 const item={category:'세이블 릴리 100%헷 아잔틱',note:'',attributes:{entry_traits:{morph:'세이블 릴리 100%헷 아잔틱'}}},before=structuredClone(item);
 assert.equal(notes.itemText(item),item.category);
 assert.equal(notes.itemText({...item,note:'세이블릴리 헷100아잔틱'}),'세이블릴리 헷100아잔틱');
 assert.equal(notes.itemText({...item,note:'부모 확인'}),'세이블 릴리 100%헷 아잔틱 · 부모 확인');
 assert.equal(notes.itemText(item,{morph:'세이블 아잔틱',memo:'PCR 확인'}),'세이블 아잔틱 · PCR 확인');
 assert.equal(notes.itemText({category:'66%헷 아잔틱',note:'100%헷 아잔틱'}),'66%헷 아잔틱 · 100%헷 아잔틱');
 assert.equal(notes.itemText({note:'직해칭 개체'}),'직해칭 개체');
 assert.equal(notes.itemText({}), '');assert.deepEqual(item,before);
});

test('paginated overlays may preserve authored line breaks without changing legacy notes or morph deduplication',()=>{
 const item={category:'100%헷 아잔틱',note:' 첫 줄  설명\r\n  둘째\t줄\n마지막 안내 '},before=structuredClone(item);
 assert.equal(notes.itemText(item), '100%헷 아잔틱 · 첫 줄 설명 둘째 줄 마지막 안내');
 assert.equal(notes.itemText(item,{}, {preserveLines:true}), '100%헷 아잔틱 · 첫 줄 설명\n둘째 줄\n마지막 안내');
 assert.equal(notes.itemText({...item,note:'헷100아잔틱\n부모 확인'}, {}, {preserveLines:true}), '헷100아잔틱\n부모 확인');
 assert.equal(notes.itemText({note:'첫 줄\n둘째 줄'},{memo:'첫 줄\n둘째 줄'}, {preserveLines:true}), '첫 줄\n둘째 줄');
 assert.equal(notes.itemText({note:'첫 줄\n둘째 줄'},{memo:'첫 줄 둘째 줄'}, {preserveLines:true}), '첫 줄\n둘째 줄');
 assert.equal(notes.itemText({note:'null'},{memo:' \r\n '}, {preserveLines:true}), '');
 assert.deepEqual(item,before);
});

test('national P2 renders a morph even with an empty note and clears it on the next specimen',()=>{
 const source=fs.readFileSync(require.resolve('../public/auction-live.html'),'utf8');
 const functions=source.slice(source.indexOf('function pageTwoInfoTraits('),source.indexOf('function pageTwoParents('));
 const c=vm.createContext({CreoBroadcastItemNotes:notes,CreoAuctionContract:contract,esc:String});vm.runInContext(functions,c);
 const render=(item,show=true)=>c.pageTwoInlineInfo(item,'',show,true,false,{},true);
 const item={name:'A01',category:'세이블 릴리 100%헷 아잔틱',note:'',attributes:{checklist:'gender:U|morph:세이블 릴리 100%헷 아잔틱'}};
 assert.match(render(item),/broadcast-item-note.*세이블 릴리 100%헷 아잔틱/);
 assert.doesNotMatch(render(item,false),/broadcast-item-note|100%헷/);
 assert.doesNotMatch(render({name:'A02',note:'',category:''}),/broadcast-item-note|100%헷/);
 assert.match(render({name:'A03',category:'<img onerror="bad">'}),/&lt;img/);
});

test('pricing notes use explicit won/manwon units, clear zero values and preserve original notes',()=>{
 const item={name:'A11',startPrice:50000,note:'SPT 아잔틱 · PCR',attributes:{checklist:'memo:부모 확인'}};
 const before=structuredClone(item);
 assert.deepEqual(notes.pricingTerms(item,{bidUnitManwon:5}),['시작가 5만원','입찰단위 5만원']);
 assert.equal(notes.text(item.note,...notes.pricingTerms(item,{bidUnitManwon:10})),'SPT 아잔틱 · PCR · 시작가 5만원 · 입찰단위 10만원');
 assert.deepEqual(notes.pricingTerms({startPrice:2500},{bidUnitManwon:.25}),['시작가 0.25만원','입찰단위 0.25만원']);
 for(const value of [0,null,undefined,-5,Infinity,NaN,'<img>',1000000])assert.deepEqual(notes.pricingTerms({startPrice:0},{bidUnitManwon:value}),[]);
 for(const mode of ['quiz','buy_now'])assert.deepEqual(notes.pricingTerms({...item,attributes:{checklist:`sale_mode:${mode}`}},{bidUnitManwon:5}),[]);
 assert.deepEqual(item,before);
});
test('notes normalize, deduplicate and escape without a placeholder or lost tail',()=>{
 assert.equal(notes.markup('none',' null '),'');assert.equal(notes.text('  흰 벽\n부모 확인  ','흰 벽 부모 확인'),'흰 벽 부모 확인');
 const long='아주 긴 설명 '.repeat(200)+'끝부분';
 const html=notes.markup('<img onerror=alert(1)>',long);
 assert.ok(html.includes('끝부분'));assert.ok(html.includes('&lt;img'));assert.ok(!html.includes('<img'));
});

test('material pricing keeps a blank numeric unit label at zero without inventing a bid increment',()=>{
 const item={startPrice:0},pricing={bidUnitManwon:0},before=structuredClone(pricing);
 assert.deepEqual(notes.pricingTerms(item,pricing,{showZeroUnit:true}),['입찰단위 만원']);
 assert.deepEqual(notes.pricingTerms(item,{bidUnitManwon:5},{showZeroUnit:true}),['입찰단위 5만원']);
 assert.deepEqual(notes.pricingTerms(item,pricing),[]);
 for(const unit of [null,undefined,-1,NaN,Infinity,'bad'])assert.deepEqual(notes.pricingTerms(item,{bidUnitManwon:unit},{showZeroUnit:true}),[]);
 for(const mode of ['quiz','buy_now'])assert.deepEqual(notes.pricingTerms({attributes:{checklist:`sale_mode:${mode}`}},pricing,{showZeroUnit:true}),[]);
 assert.deepEqual(pricing,before);
});
test('rendered P2 keeps notes after the traits on a dedicated row; next item clears the row',()=>{
 const source=fs.readFileSync(require.resolve('../public/auction-live.html'),'utf8');
 const functions=source.slice(source.indexOf('function pageTwoInfoTraits('),source.indexOf('function pageTwoParents('));
 const c=vm.createContext({CreoBroadcastItemNotes:notes,CreoAuctionContract:contract,esc:String});vm.runInContext(functions,c);
 c.item={name:'A01',attributes:{checklist:'gender:M|weight:20|memo:같은 비고'},note:'같은 비고'};
 const result=vm.runInContext('pageTwoInlineInfo(item, "")',c);
 assert.equal((result.match(/같은 비고/g)||[]).length,1);assert.match(result,/has-item-note/);
 assert.ok(result.indexOf('broadcast-item-note')>result.indexOf('item-inline-traits'));
 assert.ok(!vm.runInContext('pageTwoInfoTraits(item)',c).some(row=>row.text==='같은 비고'));
 c.item={name:'B01'};assert.doesNotMatch(vm.runInContext('pageTwoInlineInfo(item, "")',c),/broadcast-item-note|has-item-note|같은 비고/);
});
test('note observers are disconnected on item replacement and when returning to standby',()=>{
 const source=fs.readFileSync(require.resolve('../public/broadcast-item-notes'),'utf8');let disconnects=0,observers=0;
 const c=vm.createContext({document:{},ResizeObserver:class{constructor(){observers++}observe(){}disconnect(){disconnects++}}});vm.runInContext(source,c);
 const node=()=>({isConnected:true,firstElementChild:{scrollWidth:2000},clientWidth:500,style:{setProperty(){}},dataset:{}});
 let current=node();const container={querySelector:()=>current};
 c.CreoBroadcastItemNotes.hydrate(container);c.CreoBroadcastItemNotes.hydrate(container);assert.equal(observers,1);
 current=node();c.CreoBroadcastItemNotes.hydrate(container);assert.equal(disconnects,1);assert.equal(current.dataset.overflow,'1');
 current=null;c.CreoBroadcastItemNotes.hydrate(container);assert.equal(disconnects,2);
});
test('P2 content sizing overrides saved height and separates the note from the identity row',()=>{
 const css=fs.readFileSync(require.resolve('../public/broadcast-item-notes.css'),'utf8');
 const card=css.match(/body\[data-page="2"\] #stage \.item-copy\.is-inline-info\{([^}]+)\}/)[1];
 assert.match(card,/width:max-content!important/);assert.match(card,/height:auto!important/);assert.match(card,/min-height:0!important/);
 assert.doesNotMatch(card,/(?:^|;)(?:top|left|right):/);
 assert.match(card,/flex-direction:column/);
 const source=fs.readFileSync(require.resolve('../public/auction-live.html'),'utf8');
 const functions=source.slice(source.indexOf('function pageTwoInfoTraits('),source.indexOf('function pageTwoParents('));
 const c=vm.createContext({CreoBroadcastItemNotes:notes,CreoAuctionContract:contract,esc:String});vm.runInContext(functions,c);
 for(const note of ['', '짧은 비고', '긴 비고 '.repeat(100)]){
  const html=c.pageTwoInlineInfo({name:'A01',note,attributes:{checklist:'gender:F|weight:28'}},'');
  assert.match(html,/item-inline-main/);
  if(note)assert.match(html,/<\/div><\/div><div class="broadcast-item-note">/);
 }
 // Neither row must demand 100% of the configured box's width via flex-basis.
 assert.doesNotMatch(css,/flex:(?:0 0 100%|1 1 0)|flex-basis:calc\(100%/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);assert.match(css,/white-space:normal/);
});
test('P2 notes can be hidden in both layouts without removing identity or traits; undefined keeps existing visibility',()=>{
 const source=fs.readFileSync(require.resolve('../public/auction-live.html'),'utf8');let inline=true;
 const c=vm.createContext({CreoBroadcastVendorMark:require('../public/broadcast-vendor-mark'),CreoBroadcastTextLayout:textLayout,CreoBroadcastItemNotes:notes,CreoAuctionContract:contract,esc:String,money:String,
  CreoBroadcastStandby:require('../public/broadcast-standby'),channelId:'alpha',editorMode:false,
  CreoBroadcastProfiles:{resolve:()=>({settings:{page2InfoLayout:inline?'inline-traits':'standard'}})},
  vendorLogo:()=>'',pageTwoProgress:()=>'',pageTwoBidders:()=>'',pageTwoParents:()=>'',banner:()=>'',showBanner:()=>false,pageTicker:()=>''});
 for(const name of ['pageTwoInfoTraits','pageTwoInlineInfo','pageTwo']){const start=source.indexOf('function '+name+'('),end=source.indexOf('\nfunction ',start+1);vm.runInContext(source.slice(start,end),c);}
 const item={id:'live',name:'A01',status:'live',note:'검토할 비고',attributes:{checklist:'gender:M|weight:20|memo:체크리스트 비고'}};
 for(inline of [true,false]){
  const state={mode:'live',activeItemId:'live',page2NoteOn:false};
  const hidden=c.pageTwo({},state,[item],[]);assert.match(hidden,/A01/);assert.doesNotMatch(hidden,/검토할 비고|체크리스트 비고|broadcast-item-note|has-item-note/);
  if(inline){assert.match(hidden,/수컷/);assert.match(hidden,/20g/);}
  assert.match(c.pageTwo({},{...state,page2NoteOn:true},[item],[]),/검토할 비고/);
  assert.match(c.pageTwo({},{...state,page2NoteOn:undefined},[item],[]),/검토할 비고/);
 }
});
test('embedded P2 settings submit the note toggle without submitting auction status',()=>{
 const source=fs.readFileSync(require.resolve('../public/auction-control.html'),'utf8');
 assert.match(source,/name="page2NoteOn" type="checkbox"> 비고 표시/);
 const start=source.indexOf('const compactPageFields='),end=source.indexOf('\nfunction updatePositionWarnings',start);
 const c=vm.createContext({page:2,isBasicDice:()=>false});vm.runInContext(source.slice(start,end),c);
 c.input={page2NoteOn:false,page2InfoOn:true,mode:'sold',activeItemId:'stale'};
 const result=vm.runInContext('compactPatch(input)',c);
 assert.equal(result.page2NoteOn,false);assert.equal(result.page2InfoOn,true);assert.equal(result.mode,undefined);assert.equal(result.activeItemId,undefined);
});

test('P2 pricing follows live settings, item changes and note visibility in both layouts',()=>{
 const source=fs.readFileSync(require.resolve('../public/auction-live.html'),'utf8');let inline=true;
 const c=vm.createContext({CreoBroadcastVendorMark:require('../public/broadcast-vendor-mark'),CreoBroadcastTextLayout:textLayout,CreoBroadcastItemNotes:notes,CreoAuctionContract:contract,esc:String,money:String,
  CreoBroadcastStandby:require('../public/broadcast-standby'),channelId:'alpha',editorMode:false,
  CreoBroadcastProfiles:{resolve:()=>({settings:{page2InfoLayout:inline?'inline-traits':'standard'}})},
  vendorLogo:()=>'',pageTwoProgress:()=>'',pageTwoBidders:()=>'',pageTwoParents:()=>'',banner:()=>'',showBanner:()=>false,pageTicker:()=>''});
 for(const name of ['pageTwoInfoTraits','pageTwoInlineInfo','pageTwo']){const start=source.indexOf('function '+name+'('),end=source.indexOf('\nfunction ',start+1);vm.runInContext(source.slice(start,end),c);}
 const item={id:'live',name:'A11',status:'live',startPrice:50000,note:'SPT 아잔틱 · PCR'};
 for(inline of [true,false]){
  const state={mode:'live',activeItemId:item.id};
  const render=(record,unit=5,s=state)=>c.pageTwo({},s,[record],[],{}, {bidUnitManwon:unit});
  assert.match(render(item),/SPT 아잔틱 · PCR · 시작가 5만원 · 입찰단위 5만원/);
  assert.match(render({...item,startPrice:100000},10),/시작가 10만원 · 입찰단위 10만원/);
  assert.doesNotMatch(render({...item,name:'B01',note:'',startPrice:0},0),/SPT|시작가 5만원|입찰단위|broadcast-item-note/);
  assert.doesNotMatch(render(item,5,{...state,page2NoteOn:false}),/SPT|시작가 5만원|입찰단위/);
  assert.doesNotMatch(render(item,5,{mode:'standby',activeItemId:''}),/시작가 5만원|입찰단위/);
 }
 assert.match(source,/pageTwo\(data.channel,state,items,assets,progress,data.pricing\)/);
});
