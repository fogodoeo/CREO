'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
const source=file=>fs.readFileSync(require.resolve('../public/'+file),'utf8'),tick=()=>new Promise(setImmediate);
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dates=Array.from({length:12},(_,i)=>'2026-11-'+String(i*2+1).padStart(2,'0'));
function fixtureData(){
 return {rounds:dates.map((date,i)=>({channelId:'national-cre-'+i,familyId:'national-cre',date})),vendors:Array.from({length:55},(_,i)=>({id:'v'+i,name:'가상 업체 '+i,phone:'010-0000-'+String(i).padStart(4,'0'),bankHolder:'<예금주>',members:[{channelId:'national-cre',familyId:'national-cre',vendorId:'v'+i,status:'active',active:true,region:'경기'}],broadcasts:dates.map((date,j)=>({date,familyId:'national-cre',region:'경기',itemCount:1,rounds:[{channelId:'national-cre-'+j,archiveId:j===0?'old':'',status:'active',itemCount:1}]}))}))};
}
async function page(){
 const {document,window}=parseHTML(source('operator-vendors.html'));
 for(const select of document.querySelectorAll('select'))Object.defineProperty(select,'value',{value:'',writable:true});
 const calls=[];vm.runInNewContext(source('operator-vendors.js'),{document,URLSearchParams,location:{search:'?program=national-cre'},CreoPlatform:{escapeHtml:esc,api:async(path,options)=>{calls.push([path,options]);return fixtureData();}}});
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
