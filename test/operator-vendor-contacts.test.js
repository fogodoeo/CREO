'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
const source=file=>fs.readFileSync(require.resolve('../public/'+file),'utf8');
const tick=()=>new Promise(setImmediate);
const escapeHtml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function setup(){
 const {document,window}=parseHTML(source('operator-vendors.html'));
 for(const select of document.querySelectorAll('select'))Object.defineProperty(select,'value',{value:'',writable:true});
 const member={channelId:'national-cre',familyId:'national-cre',vendorId:'v',status:'active',active:true,region:'경기'};
 const vendors=[
  {id:'1',name:'연락처 업체',manager:'대표 이름',phone:'010-1234-5678',members:[member],broadcasts:[]},
  {id:'2',name:'번호 없는 업체',bankHolder:'별도 예금주',phone:'',members:[member],broadcasts:[]},
  {id:'3',name:'<긴 업체명>',phone:'잘못된 번호',members:[member],broadcasts:[]}
 ];
 const requests=[];
 vm.runInNewContext(source('operator-vendors.js'),{document,URLSearchParams,location:{search:'?program=national-cre'},CreoPlatform:{escapeHtml,api:async(path,options)=>{requests.push([path,options]);return{vendors,rounds:[]};}}});
 document.dispatchEvent(new window.Event('DOMContentLoaded'));await tick();
 return{document,window,requests};
}
test('directory shows contact before expanding details and only valid stored numbers become telephone links',async()=>{
 const {document,requests}=await setup();
 const rows=document.querySelectorAll('.vendor-row');
 const telephone=rows[0].querySelector('header .vendor-contact a');
 assert.equal(telephone.getAttribute('href'),'tel:01012345678');
 assert.equal(telephone.textContent,'010-1234-5678');
 assert.equal(telephone.getAttribute('aria-label'),'연락처 업체 010-1234-5678 전화 걸기');
 assert.match(rows[0].querySelector('header').textContent,/대표 이름/);
 assert.equal(rows[0].querySelector('details').hasAttribute('open'),false);
 assert.equal(rows[1].querySelector('a[href^="tel:"]'),null);
 assert.match(rows[1].querySelector('header').textContent,/별도 예금주 · 예금주 기준/);
 assert.match(rows[1].querySelector('header').textContent,/전화번호 미등록/);
 assert.equal(rows[2].querySelector('a[href^="tel:"]'),null);
 assert.equal(rows[2].querySelector('h2').textContent,'<긴 업체명>');
 assert(requests.every(([path,options])=>path==='operator-vendors'&&!options));
});
test('directory finds stored numbers regardless of separators and searches the existing bank holder alias without changing identity',async()=>{
 const {document,window}=await setup(),search=document.getElementById('search');
 for(const query of ['01012345678','010 1234 5678','1234-5678','대표 이름']){
  search.value=query;search.dispatchEvent(new window.Event('input'));
  assert.equal(document.querySelectorAll('.vendor-row').length,1,query);
  assert.equal(document.querySelector('.vendor-row h2').textContent,'연락처 업체',query);
 }
 search.value='별도 예금주';search.dispatchEvent(new window.Event('input'));
 assert.equal(document.querySelector('.vendor-row h2').textContent,'번호 없는 업체');
 search.value='000000';search.dispatchEvent(new window.Event('input'));
 assert.equal(document.querySelectorAll('.vendor-row').length,0);
 document.getElementById('reset').click();assert.equal(document.querySelectorAll('.vendor-row').length,3);
});
