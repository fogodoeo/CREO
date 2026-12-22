'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {parseHTML}=require('linkedom');
const source=name=>fs.readFileSync(require.resolve('../public/operator-vendors.'+name),'utf8');
const tick=()=>new Promise(setImmediate);
const data={vendors:[{name:'첫 업체',status:'pending'},{name:'등록 <테스트>',status:'held'},{name:'둘째',status:'none'}]};
function page(){
 const {window,document}=parseHTML(source('html')),$=id=>document.getElementById(id);
 Object.defineProperty($('permit-scope'),'value',{writable:true,value:'participating'});
 const requests=[],urls=[];
 vm.runInNewContext(source('js'),{document,window,history:{replaceState:(_s,_t,url)=>urls.push(url)},
  location:{search:'?program=national-cre&permit=pending'},URLSearchParams,AbortSignal,
  CreoPlatform:{escapeHtml:v=>String(v).replaceAll('<','&lt;').replaceAll('>','&gt;'),
   api:(url,opts)=>new Promise((resolve,reject)=>requests.push({resolve,reject,url,opts}))}});
 document.dispatchEvent(new window.Event('DOMContentLoaded'));
 const filter=key=>document.querySelector('[data-choice="'+key+'"]');
 const update=(id,kind,value)=>{$(id).value=value;$(id).dispatchEvent(new window.Event(kind));};
 return {requests,urls,filter,update,$,window,document};
}
test('permit link queries only the restricted summary, shows unanswered first, and keeps names as text',async()=>{
 const {requests,urls,filter,update,$,document}=page();
 assert.deepEqual(requests.map(r=>r.url),['operator-vendors/permit-status']);
 assert.equal(requests[0].opts.cache,'no-store');assert.ok(!requests[0].opts.body);
 assert.ok(document.querySelector('.directory-filters').hidden);
 requests[0].resolve(data);await tick();
 assert.equal(filter('pending').getAttribute('aria-pressed'),'true');
 assert.equal($('rows').textContent,'첫 업체미선택');
 filter('all').click();
 assert.equal($('rows').querySelectorAll('li').length,3);
 assert.match($('rows').textContent,/등록 <테스트>보유/);
 assert.match($('rows').textContent,/둘째허가 해당사항 없음/);
 filter('none').click();assert.equal($('rows').textContent,'둘째허가 해당사항 없음');
 filter('pending').click();update('permit-search','input','첫업체');
 assert.equal($('rows').querySelectorAll('li').length,1);
 update('permit-search','input','없는 업체');assert.match($('rows').textContent,/검색 결과가 없습니다/);
 assert.equal(requests.length,1);assert.match(urls.at(-1),/permit=pending/);
});
test('late responses, failures, expiry and restored tabs never present stale answers as pending',async()=>{
 const {requests,update,$,window}=page();
 update('permit-scope','change','other');
 assert.equal(requests[1].url,'operator-vendors/permit-status?scope=other');
 requests[1].resolve({vendors:[{name:'가상 패널',status:'held'}]});await tick();
 requests[0].resolve(data);await tick();assert.match($('rows').textContent,/모든 업체가 선택/);
 $('reload').click();assert.equal($('rows').textContent,'');
 requests[2].reject(Error('db offline'));await tick();assert.match($('status').textContent,/불러오지 못했/);
 assert.doesNotMatch($('rows').textContent,/모든 업체가 선택/);
 $('reload').click();requests[3].resolve({vendors:[{name:'가상 업체',status:null}]});await tick();
 assert.equal($('rows').textContent,'');assert.equal($('status').getAttribute('role'),'alert');
 $('reload').click();requests[4].resolve(data);await tick();assert.match($('rows').textContent,/첫 업체/);
 window.dispatchEvent(Object.assign(new window.Event('pageshow'),{persisted:true}));
 assert.equal($('rows').textContent,'');requests[5].reject({status:401});await tick();
 assert.match($('status').textContent,/로그인/);assert.equal($('rows').querySelector('a').getAttribute('href'),'/main');
});
