'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
const source=file=>fs.readFileSync(require.resolve('../public/'+file),'utf8'),tick=()=>new Promise(setImmediate);
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dates=Array.from({length:12},(_,i)=>'2026-11-'+String(i*2+1).padStart(2,'0'));
function fixtureData(){
 return {rounds:dates.map((date,i)=>({channelId:'national-cre-'+i,familyId:'national-cre',date})),vendors:Array.from({length:55},(_,i)=>({id:'v'+i,name:'가상 업체 '+i,phone:'010-0000-'+String(i).padStart(4,'0'),bankHolder:'<예금주>',members:[{channelId:'national-cre',familyId:'national-cre',vendorId:'v'+i,status:'active',active:true,region:'경기'}],broadcasts:dates.map((date,j)=>({date,familyId:'national-cre',region:'경기',itemCount:1,rounds:[{channelId:'national-cre-'+j,archiveId:j===0?'old':'',status:'active',itemCount:1}]}))}))};
}
async function page(data=fixtureData()){
 const {document,window}=parseHTML(source('operator-vendors.html'));
 for(const select of document.querySelectorAll('select'))Object.defineProperty(select,'value',{value:'',writable:true});
 const calls=[];vm.runInNewContext(source('operator-vendors.js'),{document,URLSearchParams,location:{search:'?program=national-cre'},CreoPlatform:{escapeHtml:esc,api:async(path,options)=>{calls.push([path,options]);return data;}}});
 document.dispatchEvent(new window.Event('DOMContentLoaded'));await tick();
 return{document,window,calls};
}
function toggle(detail,open,window){detail.toggleAttribute('open',open);detail.dispatchEvent(new window.Event('toggle'));}
test('55 vendors keep historical DOM absent until one is opened, then release that DOM on close without requests',async()=>{
 const {document,window,calls}=await page(),rows=document.getElementById('rows');
 assert.equal(rows.querySelectorAll('.vendor-row').length,55);
 assert.equal(rows.querySelectorAll('a[href^="tel:"]').length,55);
 assert.equal(rows.querySelectorAll('.vendor-broadcasts li').length,0);
 assert.equal(rows.querySelectorAll('.vendor-detail').length,0);
 const before=rows.querySelectorAll('*').length,detail=rows.querySelector('.vendor-disclosure');
 toggle(detail,true,window);
 assert.equal(rows.querySelectorAll('.vendor-broadcasts li').length,12);
 assert.equal(rows.querySelectorAll('.vendor-detail').length,1);
 assert.match(detail.querySelector('.vendor-broadcasts a').getAttribute('href'),/archive=old/);
 assert.equal(detail.querySelector('dd').textContent,'담당자 미등록 · 010-0000-0000');
 assert.equal(detail.querySelectorAll('dd')[1].textContent,'<예금주>');
 assert.equal(detail.querySelector('예금주'),null);
 toggle(detail,false,window);assert.equal(rows.querySelectorAll('*').length,before);
 assert.deepEqual(calls,[['operator-vendors',undefined]]);
});
test('search retains its input element and expanded vendor state while filtering histories and phone aliases',async()=>{
 const {document,window}=await page(),search=document.getElementById('search');
 toggle(document.querySelector('.vendor-disclosure'),true,window);
 search.value='01000000000';search.dispatchEvent(new window.Event('input'));
 assert.equal(document.getElementById('search'),search);assert.equal(search.value,'01000000000');
 assert.equal(document.querySelectorAll('.vendor-row').length,1);
 assert.equal(document.querySelectorAll('.vendor-broadcasts li').length,12);
 search.value='없는 업체';search.dispatchEvent(new window.Event('input'));
 assert.equal(document.querySelectorAll('.vendor-row').length,0);
 search.value='';search.dispatchEvent(new window.Event('input'));
 assert.equal(document.querySelectorAll('.vendor-row').length,55);
 assert.equal(document.querySelectorAll('.vendor-disclosure[open]').length,1);
 assert.equal(document.querySelectorAll('.vendor-broadcasts li').length,12);
});
test('date filtering keeps the selected exact-round actions immediately available while other history remains deferred',async()=>{
 const {document,window}=await page(),date=document.getElementById('date');
 date.value=dates[0];date.dispatchEvent(new window.Event('change'));
 const rows=document.querySelectorAll('.vendor-row');assert.equal(rows.length,55);
 for(const row of rows){
  assert.equal(row.querySelectorAll('.vendor-broadcasts li').length,1);
  const link=row.querySelector('.vendor-broadcasts a');assert.match(link.href,/channel=national-cre-0&archive=old&view=organizer/);
  assert.equal(row.querySelector('.vendor-detail'),null);
 }
 toggle(rows[0].querySelector('details'),true,window);
 assert.equal(rows[0].querySelectorAll('.vendor-broadcasts li').length,1);
 document.getElementById('reload').click();await tick();
 assert.equal(document.getElementById('date'),date);assert.equal(date.value,dates[0]);
 assert.equal(document.querySelectorAll('.vendor-detail').length,1);
});

function example(profile,channel,overrides={}){
 const familyId=channel.startsWith('clab')?'clab':'national-cre';
 const vendorId='shop-'+profile;
 return {id:profile,name:'같은 업체',phone:'010-0000-1234',bankName:'예시은행',bankAccount:'000-000-000',bankHolder:'담당자',
  members:[{channelId:channel,channelName:familyId==='clab'?'씨랩 테스트':'전국크레자랑',familyId,vendorId,status:'active',active:true}],
  broadcasts:[{familyId,date:'2026-11-09',itemCount:3,rounds:[{channelId:channel,vendorId,itemCount:3,status:'active'}]}],...overrides};
}
test('identical directory contacts display once with separate editable histories and no membership changes',async()=>{
 const data={vendors:[example('c','clab-one',{phone:'01000001234'}),example('n','national-cre',{bankAccount:'000000000'})]};
 const snapshot=JSON.stringify(data);
 const {document,window,calls}=await page(data);
 const family=document.getElementById('family'),rows=document.getElementById('rows');
 family.value='';family.dispatchEvent(new window.Event('change'));
 assert.equal(rows.querySelectorAll('article').length,1);
 assert.equal(rows.querySelectorAll('a[href^="tel:"]').length,1);
 toggle(rows.querySelector('details'),true,window);
 assert.equal(rows.querySelectorAll('.vendor-broadcasts li').length,2);
 for(const [channel,vendor] of [['clab-one','shop-c'],['national-cre','shop-n']]){
  assert.ok(rows.querySelector('a[href*="channel='+channel+'"][href*="vendor='+vendor+'"][href*="tab=vendors"]'));
  assert.ok(rows.querySelector('.vendor-broadcasts a[href*="channel='+channel+'"][href*="view=organizer"]'));
 }
 family.value='clab';family.dispatchEvent(new window.Event('change'));
 toggle(rows.querySelector('details'),true,window);
 assert.equal(rows.querySelectorAll('.vendor-broadcasts li').length,1);
 assert.equal(rows.querySelectorAll('a[href*="shop-n"]').length,0);
 assert.equal(calls.length,1);
 assert.equal(JSON.stringify(data),snapshot);
});
test('shared accounts never collapse different names, missing fields, different contacts or separate national identities',async()=>{
 const data={vendors:[example('n','national-cre'),example('b','clab-b',{name:'같은 업체 서울점'}),
  example('c','clab-c',{phone:''}),example('d','clab-d',{bankHolder:'다른 사람'}),example('e','clab-e',{bankAccount:'000000008'}),
  example('f','clab-f',{bankName:''}),example('g','clab-g',{phone:'01000001235'}),example('n2','national-cre')]};
 const {document,window}=await page(data);
 const family=document.getElementById('family');
 family.value='';family.dispatchEvent(new window.Event('change'));
 assert.equal(document.querySelectorAll('#rows article').length,data.vendors.length);
});
test('confirmed former names find the same directory history without crossing branches or bypassing contact checks',async()=>{
 for(const [old,current] of [['베누스','베누스게코'],['룸메이트','하이랭크'],['끼리끼리','무늬']]){
  const records=[example('old','clab-one',{name:old}),example('new','clab-two',{name:current}),example('branch','clab-three',{name:current+' 서울점'})];
  const {document,window}=await page({vendors:records});
  const family=document.getElementById('family'),input=document.getElementById('search'),rows=document.getElementById('rows');
  family.value='';family.dispatchEvent(new window.Event('change'));
  assert.deepEqual([...rows.querySelectorAll('h2')].map(e=>e.textContent),[current,current+' 서울점']);
  for(const query of [old,current]){
   input.value=query;input.dispatchEvent(new window.Event('input'));
   const row=rows.querySelector('article');
   assert.equal(row.querySelector('h2').textContent,current);
   toggle(row.querySelector('details'),true,window);
   assert.equal(row.querySelectorAll('.vendor-broadcasts li').length,2);
  }
  records[0].bankHolder='다른 정산자';
  document.getElementById('reload').click();await tick();
  input.value='';input.dispatchEvent(new window.Event('input'));
  assert.equal(rows.querySelectorAll('article').length,3);
  assert.equal(rows.querySelector('h2').textContent,old);
 }
});
