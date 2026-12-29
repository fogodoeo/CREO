'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {randomUUID}=require('node:crypto'),{createFixture}=require('../tools/vendor-portal-preview.cjs');
async function fixture(t){
 const f=await createFixture();t.after(f.close);const owner=await f.login('01000000001'),other=await f.login('01000000002');
 const id=(await f.post(owner,'register',{name:'홍보 테스트',region:'서울·인천',phone:'01000000001'})).json().id;
 const tasks=(c=owner,company=id)=>f.call(c,'GET','/api/platform/vendor-access/tasks?company='+company);
 const promo=()=>f.call(owner,'GET','/api/platform/promo-center?month=2026-09',undefined,{'x-creo-admin':f.secret});
 const change=async(body,admin=true)=>f.call(owner,'POST','/api/platform/promo-center',{requestId:randomUUID(),...(admin?{revision:(await promo()).json().revision}:{company:id}),...body},admin?{'x-creo-admin':f.secret}:{});
 const assign=async(date)=>change({action:'assign',date,slot:'afternoon',vendorId:id,templateId:'a6c7e2ec-e54b-4cdd-a4c7-0b23bc347ade'});
 return {...f,id,owner,other,tasks,promo,change,assign};
}
function noAssignments(body){
 assert.doesNotMatch(JSON.stringify(body),/promoAttention|promoSummary|promoUnavailable|templateId|assignmentId|01000000001|bankAccount|actorId|loginPhone/);
}
test('vendor task feed still requires live membership; never sends archived assignments or signer fields',async t=>{
 const f=await fixture(t);assert.equal((await f.tasks(f.client())).status,401);assert.equal((await f.tasks(f.other)).status,403);
 noAssignments((await f.tasks()).json());
 const a=(await f.assign('2026-09-23')).json();assert.ok(a.id);
 const status=await f.tasks();assert.equal(status.status,200);noAssignments(status.json());assert.ok(!status.body.includes(a.id));
 await f.post(f.owner,'logout',{});assert.equal((await f.tasks()).status,401);
});
test('archived assignments survive completion, cancellation and restart without returning to the task list',async t=>{
 const f=await fixture(t),old=(await f.assign('2026-09-23')).json(),today=(await f.assign('2026-09-24')).json(),future=(await f.assign('2026-10-14')).json();
 f.advance(24*3600000);noAssignments((await f.tasks()).json());
 f.advance(5*3600000);
 const complete={action:'complete',id:today.id,templateId:'a6c7e2ec-e54b-4cdd-a4c7-0b23bc347ade',version:1,url:'https://cafe.naver.com/reptilia/8765432',requestId:randomUUID()};
 const done=await f.change(complete,false);assert.equal(done.status,200,done.body);assert.equal((await f.change(complete,false)).json().duplicate,true);
 noAssignments((await f.tasks()).json());
 assert.ok((await f.promo()).json().assignments.some(a=>a.id===old.id));
 await f.change({action:'cancel',id:old.id});f.restart();noAssignments((await f.tasks()).json());
 const saved=(await f.promo()).json().assignments;
 assert.ok(saved.some(a=>a.id===today.id&&a.status==='completed'));
 await f.change({action:'cancel',id:future.id});noAssignments((await f.tasks()).json());
});
test('the primary workflow never blocks on legacy manuscripts or reads their rows',async t=>{
 const f=await fixture(t),normal=f.repository.getRowsByKeys.bind(f.repository),key=require('../platform-core').channelKey('national-cre','setting','promo-center');
 let reads=0;f.repository.getRowsByKeys=async keys=>{if(keys.includes(key)){reads++;throw Error('isolated promo read failure')}return normal(keys);};
 const response=await f.tasks();assert.equal(response.status,200,response.body);const s=response.json();assert.equal(reads,0);noAssignments(s);assert.equal(typeof s.bookingAttention,'boolean');assert.equal(typeof s.settlementAttention,'boolean');
 f.repository.getRowsByKeys=normal;
});
test('obsolete schedule, upload prompts and completion forms are absent from vendor and operator navigation',()=>{
 const source=path=>fs.readFileSync(require.resolve('../public/'+path),'utf8');
 for(const path of ['vendor-portal-shell.js','vendor-access.js','vendor-access.html','booking-workspace-link.js','operator-shell-model.js','operator-embed.js']){
   assert.doesNotMatch(source(path),/promo-center\.html|promoAttention|promoSummary|promo-library-entry|게시 일정|홍보 일정·원고/,path);
 }
 assert.doesNotMatch(source('promo-center.html'),/calendar-view|capacity-form|assign"|form-dialog|게시 일정/);
 assert.doesNotMatch(source('promo-center.js'),/api\/platform\/promo-center|openAssignedPreview|data-template-edit|renderCalendar/);
 assert.match(source('promo-center.js'),/api\/platform\/promo-library/);
 assert.match(source('ong/entries.js'),/promoLink/);
 assert.doesNotMatch(source('ong/seller.js'),/promoLink/);
});
