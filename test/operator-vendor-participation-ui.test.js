'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
const source=file=>fs.readFileSync(require.resolve('../public/'+file),'utf8'),tick=()=>new Promise(setImmediate);
const regions=['서울·인천','경기','전라·충청','대구·경북','부산·울산·경남'];
function initial(){return {participation:{version:7,regions,vendors:[{id:'root-a',enabled:true,region:0},{id:'root-b',enabled:false,region:2}]},rounds:[],vendors:['a','b'].map((id,i)=>({id:'shared-'+id,name:'동명 업체',manager:'담당 '+id,phone:'0100000000'+i,members:[{vendorId:'root-'+id,channelId:'national-cre',familyId:'national-cre',active:true,status:'active',region:regions[i]}],broadcasts:[{familyId:'national-cre',date:'2026-11-09',region:regions[i],rounds:[],itemCount:0}]}))};}
async function setup(handler){
 const {document,window}=parseHTML(source('operator-vendors.html'));for(const el of document.querySelectorAll('select'))Object.defineProperty(el,'value',{value:'',writable:true});
 let data=initial(),serial=0;const calls=[];
 const api=async(path,options)=>{const body=options?.body&&JSON.parse(options.body);calls.push({path,body});if(handler){const result=await handler({path,body,data,setData:d=>data=d,calls});if(result!==undefined)return result;}return structuredClone(data);};
 vm.runInNewContext(source('operator-vendors.js'),{document,URLSearchParams,AbortSignal,crypto:{randomUUID:()=>String(++serial)},location:{search:'?program=national-cre'},CreoPlatform:{escapeHtml:String,api}});
 document.dispatchEvent(new window.Event('DOMContentLoaded'));await tick();
 return {document,window,calls,$:id=>document.getElementById(id),toggle:id=>document.querySelector(`[data-participation-toggle="${id}"]`),region(id,value){const select=document.querySelector(`[data-participation-region="${id}"]`);Object.defineProperty(select,'value',{value,writable:true});select.dispatchEvent(new window.Event('change',{bubbles:true}));},retry(id){document.querySelector(`[data-participation-retry="${id}"]`).click();}};
}
function changed(data,body){const next=structuredClone(data);next.participation.version++;Object.assign(next.participation.vendors.find(v=>v.id===body.vendorId),{enabled:body.enabled,region:body.region});return next;}
test('inline controls use root identity, preserve Seoul zero and remembered excluded region, and require explicit action',async()=>{
 const f=await setup();assert.equal(f.calls.length,1);assert.equal(f.toggle('root-a').getAttribute('aria-checked'),'true');assert.equal(f.toggle('root-b').getAttribute('aria-checked'),'false');
 assert.equal(f.document.querySelector('[data-participation-region="root-a"] option[selected]').value,'0');
 assert.equal(f.document.querySelector('[data-participation-region="root-b"] option[selected]').value,'2');
 f.$('date').value='2026-11-09';f.$('date').dispatchEvent(new f.window.Event('change'));assert.equal(f.toggle('root-a').disabled,true);assert.match(f.$('scope').textContent,/방송 기록 조회/);
 f.toggle('root-a').dispatchEvent(new f.window.Event('click',{bubbles:true}));await tick();assert.equal(f.calls.length,1);
});
test('one in-flight command blocks duplicates; success updates canonical state and reloads links',async()=>{
 let release;const f=await setup(async({body,data,setData})=>{if(body)return new Promise(resolve=>release=()=>{const next=changed(data,body);setData(next);resolve({mode:'regional-cycle-v1',version:next.participation.version,regions,vendors:next.participation.vendors.map(v=>({id:v.id,participation:v}))});});});
 f.toggle('root-a').click();f.toggle('root-b').dispatchEvent(new f.window.Event('click',{bubbles:true}));await tick();assert.equal(f.calls.filter(c=>c.body).length,1);assert.equal(f.toggle('root-a').disabled,true);assert.match(f.$('rows').textContent,/저장 중/);
 assert.deepEqual(f.calls[1].body,{type:'participation',vendorId:'root-a',enabled:false,region:0,expectedVersion:7,requestId:'1'});
 release();await tick();await tick();assert.equal(f.toggle('root-a').getAttribute('aria-checked'),'false');assert.match(f.$('rows').textContent,/저장됨/);assert.equal(f.toggle('root-a').disabled,false);
});
test('503 restores authoritative controls, retains retry intent and reuses the idempotency key',async()=>{
 let fail=true;const f=await setup(({body,data,setData})=>{if(!body)return;if(fail){fail=false;throw Object.assign(Error('일시 오류'),{status:503});}const next=changed(data,body);setData(next);return {mode:'regional-cycle-v1',version:next.participation.version,regions,vendors:next.participation.vendors.map(v=>({id:v.id,participation:v}))};});
 f.region('root-a','4');await tick();assert.equal(f.document.querySelector('[data-participation-region="root-a"] option[selected]').value,'0');assert.match(f.$('rows').textContent,/일시 오류/);
 f.retry('root-a');await tick();await tick();const posts=f.calls.filter(c=>c.body);assert.equal(posts.length,2);assert.deepEqual(posts[0].body,posts[1].body);assert.equal(f.document.querySelector('[data-participation-region="root-a"] option[selected]').value,'4');
});
test('409 reads new version before explicit retry without automatically overwriting it',async()=>{
 let fail=true;const f=await setup(({body,data,setData})=>{if(!body)return;if(fail){fail=false;const fresh=structuredClone(data);fresh.participation.version=20;fresh.participation.vendors[0].region=1;setData(fresh);throw Object.assign(Error('설정이 변경되었습니다.'),{status:409});}const next=changed(data,body);setData(next);return {mode:'regional-cycle-v1',version:next.participation.version,regions,vendors:next.participation.vendors.map(v=>({id:v.id,participation:v}))};});
 f.region('root-a','4');await tick();await tick();assert.equal(f.calls.filter(c=>c.body).length,1);assert.equal(f.document.querySelector('[data-participation-region="root-a"] option[selected]').value,'1');
 f.retry('root-a');await tick();await tick();const posts=f.calls.filter(c=>c.body);assert.equal(posts[1].body.expectedVersion,20);assert.notEqual(posts[0].body.requestId,posts[1].body.requestId);assert.equal(posts[1].body.region,4);
});
test('saved command remains saved when following directory read fails',async()=>{
 let saved=false;const f=await setup(({body,data})=>{if(body){saved=true;const next=changed(data,body);return {mode:'regional-cycle-v1',version:next.participation.version,regions,vendors:next.participation.vendors.map(v=>({id:v.id,participation:v}))};}if(saved)throw Error('읽기 오류');});
 f.toggle('root-a').click();await tick();await tick();assert.equal(f.toggle('root-a').getAttribute('aria-checked'),'false');assert.match(f.$('rows').textContent,/저장됨 · 목록 새로고침 필요/);assert.equal(f.document.querySelector('[data-participation-retry]'),null);
});
