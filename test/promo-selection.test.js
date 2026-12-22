'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function fixture(){
 const nodes=new Map(['detail','partner-retry','partner-refresh','partner-status','copy-status'].map(id=>[id,{open:true,hidden:false,textContent:'',setAttribute(){},removeAttribute(){}}])),calls=[];
 const ctx=vm.createContext({partnerMode:'all',partnerRegions:new Set(),partnerImages:[],partnerReady:true,partnerSequence:0,state:{},$:id=>nodes.get(id),drawPost(){},syncCopyButtons(){},showPartnerRegions(){},crypto:{randomUUID:()=>String(calls.length)},request:body=>new Promise((resolve,reject)=>calls.push({body,resolve,reject})),Image:class{set src(value){queueMicrotask(()=>this.onload());}},queueMicrotask,setTimeout:()=>1,clearTimeout(){},imageURL:v=>v});
 ctx.singlePoster=()=>false;ctx.template={};
 const source=fs.readFileSync(require.resolve('../public/promo-center.js'),'utf8');vm.runInContext(source.slice(source.indexOf(' async function updatePartners('),source.indexOf('\n async function copy(')),ctx);return{ctx,calls,nodes};
}
test('opening a common manuscript starts with all partners, including after a previous none/region choice',()=>{
 const source=fs.readFileSync(require.resolve('../public/promo-center.js'),'utf8');
 const radios=['none','all','regions'].map(value=>({value,checked:false}));
 const nodes=new Map(['post-title','copy-status','detail'].map(id=>[id,{textContent:'',open:false,showModal(){this.open=true;},querySelector(){return {scrollTop:40};}}]));
 let updates=0;
 const ctx=vm.createContext({state:{templates:[{id:'new',title:'새 원고',blocks:[{type:'text',text:'소개'}]}]},partnerMode:'none',partnerRegions:new Set([1]),partnerImages:[{src:'old.png'}],partnerReady:true,
  $:id=>nodes.get(id),document:{activeElement:{},querySelectorAll:()=>radios},error(){},showPartnerRegions(){},drawPost(){},updatePartners(){updates++;}});
 nodes.set('partner-controls',{closest:()=>({hidden:false})});ctx.singlePoster=()=>false;
 vm.runInContext(source.slice(source.indexOf(' function preview('),source.indexOf('\n function syncCopyButtons(')),ctx);
 for(const previous of ['none','regions']){
  ctx.partnerMode=previous;ctx.preview('new');
  assert.equal(ctx.partnerMode,'all');assert.equal(ctx.partnerReady,false);assert.equal(ctx.partnerImages.length,0);assert.equal(ctx.partnerRegions.size,0);
  assert.deepEqual(radios.filter(r=>r.checked).map(r=>r.value),['all']);
 }
 assert.equal(updates,2);
});
test('hiding the logo grid cancels stale logos but retains the fresh permit sheets before enabling copy',async()=>{
 const f=fixture(),first=f.ctx.updatePartners();assert.equal(f.ctx.partnerReady,false);
 f.ctx.partnerMode='none';const update=f.ctx.updatePartners();assert.equal(f.ctx.partnerReady,false);
 f.calls[1].resolve({partners:{version:'current'}});await new Promise(setImmediate);
 assert.equal(f.calls[2].body.mode,'permits');
 f.calls[2].resolve({images:[{src:'permit.png',kind:'business-permits'}],permitCount:1,count:0});await update;
 f.calls[0].resolve({partners:{version:'old'}});await first;
 assert.equal(f.calls.length,3);assert.equal(f.ctx.partnerImages.length,1);
 assert.equal(f.ctx.partnerImages[0].src,'permit.png');assert.equal(f.ctx.partnerReady,true);
});

test('regional posters include their participating logos on first open and reset when switching episodes',()=>{
 const source=fs.readFileSync(require.resolve('../public/promo-center.js'),'utf8');
 const picker={hidden:true},radios=['none','all','regions'].map(value=>({value,checked:false}));
 const nodes=new Map(['post-title','copy-status','detail'].map(id=>[id,{textContent:'',showModal(){},querySelector(){return {scrollTop:40};}}]));
 nodes.set('partner-controls',{closest:()=>picker});
 const grand=require('../promo-templates.json').find(t=>t.id==='jeoncre-grand-20261223');
 const cases=[
  ['12.09 부산·울산·경남편 · 홍보원고','전국크레자랑',4],
  ['부울경편','전국크레자랑',4],
  ['12.07 대구·경북편 · 홍보원고','전국크레자랑',3],
  ['전라 / 충청편','전국크레자랑',2],
  ['경기십선','전국크레자랑',1],
  ['서울·인천편','전국크레자랑',0],
  ['지역 특별 방송','12월 9일 부울경편',4],
  ['전국크레자랑','서울·인천편과 부산·울산·경남편',null],
  [grand.name,grand.title,null],
  ['공통 포스터','전국크레자랑',null]
 ];
 nodes.set('post-format-tip',{hidden:false});
 nodes.set('post-panel-tip',{hidden:true});
 const ctx=vm.createContext({state:{templates:cases.map(([name,title],i)=>({id:String(i),name,title}))},singlePoster:()=>true,$:id=>nodes.get(id),document:{activeElement:{},querySelectorAll:()=>radios},error(){},showPartnerRegions(){},drawPost(){},updatePartners(){}});
 vm.runInContext(source.slice(source.indexOf(' function preview('),source.indexOf('\n function syncCopyButtons(')),ctx);
 for(const [i,[name,,region]] of cases.entries()){
  if(name===grand.name)ctx.state.templates[i].blocks=grand.blocks;
  ctx.partnerMode='none';ctx.partnerRegions=new Set([1]);ctx.partnerImages=[{src:'previous-episode.png'}];ctx.partnerReady=true;
  ctx.preview(String(i));
  assert.equal(nodes.get('post-panel-tip').hidden,name!==grand.name);
  assert.equal(nodes.get('post-format-tip').hidden,name===grand.name);
  const mode=region===null?'all':'regions';
  assert.equal(picker.hidden,false);assert.equal(ctx.partnerMode,mode,name);
  assert.deepEqual([...ctx.partnerRegions],region===null?[]:[region],name);
  assert.deepEqual(radios.filter(r=>r.checked).map(r=>r.value),[mode]);
  assert.equal(ctx.partnerImages.length,0);assert.equal(ctx.partnerReady,false);
 }
});
test('failed generation blocks copying; retry succeeds; closed preview ignores completion',async()=>{
 const f=fixture(),first=f.ctx.updatePartners();f.calls[0].resolve({partners:{version:'v'}});await new Promise(setImmediate);assert.equal(f.calls[1].body.catalogVersion,'v');f.calls[1].reject(Object.assign(Error('명단 변경'),{status:409}));await first;assert.equal(f.ctx.partnerReady,false);assert.equal(f.nodes.get('partner-retry').hidden,false);
 const second=f.ctx.updatePartners();f.calls[2].resolve({partners:{version:'new'}});await new Promise(setImmediate);f.calls[3].resolve({images:[{src:'https://example.com/new.png'}],count:2});await second;assert.equal(f.ctx.partnerReady,true);assert.equal(f.ctx.partnerImages[0].src,'https://example.com/new.png');
 const third=f.ctx.updatePartners();f.nodes.get('detail').open=false;f.calls[4].resolve({partners:{version:'closed'}});await third;assert.equal(f.calls.length,5);
});
