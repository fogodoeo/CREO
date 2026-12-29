'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {parseHTML}=require('linkedom');
const {registeredFixture}=require('../tools/transfer-cycle-fixture.cjs');
const controller=fs.readFileSync(require.resolve('../public/vendor-transfer-profile.js'),'utf8');

function screen(globals={}){
 const {window,document}=parseHTML('<html><body><button id="status"></button></body></html>');
 const one=s=>document.querySelector(s),create=document.createElement.bind(document);
 document.createElement=tag=>{
  const n=create(tag);
  if(tag==='dialog'){
   n.showModal=()=>{n.open=true;n.setAttribute('open','');};
   n.close=()=>{if(!n.open)return;n.open=false;n.removeAttribute('open');n.onclose();};
  }
  return n;
 };
 const patch=window.HTMLElement.prototype;
 if(!patch.setCustomValidity)patch.setCustomValidity=function(v){this.error=v};
 if(!patch.reportValidity)patch.reportValidity=function(){
   return ![...this.querySelectorAll('input,textarea')].some(e=>!e.disabled&&e.type!=='radio'&&e.error);
 };
 window.CreoContactNumber=require('../public/contact-number.js');
 vm.runInNewContext(controller,{document,window,crypto:require('node:crypto'),confirm:()=>true,...globals});
 const select=value=>{
  for(const radio of document.querySelectorAll('input[name=permitStatus]'))radio.checked=radio.value===value;
  one('input[value="'+value+'"]').onchange();
 };
 const set=(field,value)=>{const input=one('#vtp-'+field);input.value=value;input.oninput();};
 const save=()=>one('[data-save]').onclick({preventDefault(){}});
 return {one,select,set,save,window,button:one('#status'),ui:window.CreoVendorTransferProfile};
}
async function ready(check){
 for(let i=0;i<120;i++){
  if(check())return;
  await new Promise(resolve=>setTimeout(resolve,10));
 }
 assert.fail('form did not reach its expected state');
}
test('a denied status on a shared link stays quiet until a tap, then offers a scoped vendor login',async()=>{
 for(const company of ['sample / shop',{channelId:'sample',vendorId:'shop'}]){
  const calls=[],dest=[],storage=new Map(),key='event:shared';
  const {ui,one,button}=screen({location:{assign:u=>dest.push(u)},sessionStorage:{setItem:(k,v)=>storage.set(k,v)}});
  const request=async b=>{calls.push(b.action);throw Object.assign(Error('업체 로그인이 필요해요.'),{status:403,filingLogin:company})};
  await ui.ensure({key,button,request});
  assert.deepEqual(calls,['status']);
  assert.ok(!one('dialog'));
  assert.equal(button.dataset.permitStatus,'login');
  assert.equal(ui.progress(key).unavailable,true);
  assert.doesNotMatch(JSON.stringify(ui.progress(key)),/sample/);
  button.click();button.click();
  await ready(()=>one('dialog [data-filing-login]'));
  assert.deepEqual(calls,['status','read']);
  assert.equal(one('dialog form').hidden,true);
  assert.equal(one('dialog [data-save]').hidden,true);
  assert.equal(one('dialog [data-refresh]').hidden,true);
  assert.equal(dest.length,0);
  one('[data-filing-login]').click();
  const route=new URL(dest[0],'https://unit.test');
  assert.equal(route.pathname,'/vendor-access.html');
  assert.equal(route.searchParams.get('section'),'filing');
  assert.equal(route.searchParams.get('company'),typeof company==='string'?company:null);
  const target=JSON.parse(storage.get('creo-filing-return'));
  assert.deepEqual(target.company,company);
  assert.deepEqual(Object.keys(target).sort(),['company','profile','until']);
  assert.ok(target.profile&&target.until>Date.now()&&target.until<=Date.now()+600000);
  one('dialog').close();
 }
});
test('an expired vendor session in an embedded tab sends login to the top page once',async()=>{
 const opened=[],key='event:expired';
 const {window,ui,one,button}=screen({location:{assign:()=>assert.fail('must not navigate inside the tab')}});
 window.OngScreens={embedded:true,depart:href=>{opened.push(href);return true}};
 try{
  await ui.ensure({key,button,request:async()=>{throw Object.assign(Error('expired'),{status:401})}});
  assert.equal(button.dataset.permitStatus,'login');
  button.click();
  await ready(()=>one('dialog [data-filing-login]'));
  assert.match(one('.vtp-error').textContent,/로그인 시간이 만료/);
  one('[data-filing-login]').click();
  assert.deepEqual(opened,['/vendor-access.html']);
 }finally{delete window.OngScreens}
});
test('a manual retry after sign-in can read the verified profile without reloading the old page',async t=>{
 const f=await registeredFixture();t.after(()=>f.close());await f.settings();
 const {ui,one,button}=screen(),calls=[],key='event:again';
 let authorized=false;
 const request=async b=>{
  calls.push(b.action);
  if(!authorized)throw Object.assign(Error('업체 연결을 확인해 주세요.'),{status:403});
  return f.ownerPost('transfer-profile',b);
 };
 await ui.ensure({key,button,request});
 assert.equal(button.dataset.permitStatus,'unavailable');
 button.click();
 await ready(()=>one('.vtp-error')?.hidden===false);
 assert.match(one('.vtp-error').textContent,/업체 연결/);
 assert.ok(!one('[data-filing-login]'));
 assert.equal(one('[data-refresh]').hidden,false);
 authorized=true;one('[data-refresh]').click();
 await ready(()=>one('dialog form')?.hidden===false);
 assert.equal(ui.progress(key).unavailable,undefined);
 assert.deepEqual(calls,['status','read','read']);
 one('dialog').close();
});
test('vendor prompt asks only for status first, remembers none and accepts a permit later without changing login',async t=>{
 const f=await registeredFixture();t.after(()=>f.close());
 await f.settings();
 const calls=[];
 const request=b=>{calls.push(b);return f.ownerPost('transfer-profile',b)};
 const {ui,one,button,select,set,save}=screen();
 const key='owner';
 const closed=ui.ensure({key,request,button});
 await ready(()=>one('dialog form')?.hidden===false);
 assert.deepEqual(calls.map(c=>c.action),['status','read']);
 assert.ok(one('[data-details]').hidden&&one('[data-save]').hidden);
 assert.equal(one('input[value=held]').checked,false);
 assert.equal(one('input[value=none]').checked,false);
 assert.equal(one('input[value=none]').closest('label').textContent,'허가 해당사항 없음');
 select('held');
 assert.equal(one('#vtp-permitNumber').disabled,false);
 set('permitNumber','BAD');
 save();
 assert.ok(one('#vtp-permitNumber').error);
 assert.equal(calls.length,2);
 select('none');
 assert.ok(one('#vtp-permitNumber').disabled&&one('[data-field=permitNumber]').hidden);
 assert.match(one('#vtp-help').textContent,/받으면.*반드시/);
 assert.match(one('#vtp-terms').textContent,/싣지 않아요/);
 save();save();
 await ready(()=>one('dialog')===null);
 await closed;
 assert.equal(calls.filter(c=>c.action==='register').length,1);
 assert.equal(Object.hasOwn(calls.at(-1).preferences,'permitNumber'),false);
 assert.equal(button.dataset.permitStatus,'none');
 assert.match(button.textContent,/허가 해당사항 없음/);
 assert.doesNotMatch(button.getAttribute('aria-label'),/미보유|미허가/);
 const next=screen();
 await next.ui.ensure({key,request,button:next.button});
 assert.equal(next.one('dialog'),null);
 assert.equal(next.button.textContent,button.textContent);
 assert.match(next.button.getAttribute('aria-label'),/허가 해당사항 없음/);
 next.button.onclick();
 await ready(()=>next.one('dialog form')?.hidden===false);
 assert.equal(next.one('#vtp-phone').value,'010-0000-0008');
 next.select('held');
 assert.match(next.one('#vtp-terms').textContent,/허가증 정보는 옹동2 홍보에 활용돼요/);
 assert.match(next.one('#vtp-public-fields').textContent,/옹동2 홍보 이미지.*상호, 허가번호, 영업장 주소와 전화번호만 공개/);
 assert.doesNotMatch(next.one('#vtp-terms').textContent,/전국크레자랑|전크자|씨랩|RTB/);
 next.set('permitNumber','제2026-055호');
 next.save();
 await ready(()=>next.button.dataset.permitStatus==='held');
 assert.doesNotMatch(next.button.textContent,/해당사항 없음/);
 assert.equal(next.one('#vtp-address').value,'가상시 양도로 10');
 assert.equal(next.one('#vtp-permitNumber').value,'제2026-055호');
 assert.equal((await f.ownerPost('transfer-profile')).registeredProfile.phone,'01000000004');
 next.one('[data-close]').onclick();
 assert.equal(next.one('dialog'),null);
});
test('no prompt or private profile read for restricted, revoked access or company switched during slow probe',async()=>{
 const {ui,one,button}=screen();
 const never=()=>assert.fail('private profile accessed');
 assert.equal(ui.restricted({transferRestricted:true,transferProfileEditable:true}),false);
 assert.equal(ui.restricted({transferProfileEditable:false}),true);
 await ui.ensure({key:'blocked',restricted:ui.restricted({transferRestricted:true}),button,request:never});
 const calls=[];
 await ui.ensure({key:'revoked',request:async b=>{calls.push(b.action);throw Object.assign(Error('denied'),{status:403});}});
 assert.deepEqual(calls,['status']);
 let respond;
 const a=ui.ensure({key:'a',button,request:b=>b.action==='status'?new Promise(r=>respond=r):never()});
 await ui.ensure({key:'b',button,request:async()=>({permitStatus:'held',businessComplete:true})});
 respond({permitStatus:'',businessComplete:false});
 await a;
 assert.equal(one('dialog'),null);
 assert.equal(button.dataset.permitStatus,'held');
});
test('work view opens the first unanswered company even if a completed owner is listed first',async t=>{
 const f=await registeredFixture();t.after(()=>f.close());
 await f.settings();
 const {ui,one,button}=screen(),calls=[];
 const other=button.cloneNode(false);button.parentNode.appendChild(other);
 let finish;
 const first={key:'done',button,request:async b=>{
  calls.push('done:'+b.action);return new Promise(r=>{finish=r;});
 }};
 const second={key:'todo',button:other,request:b=>{
  calls.push('todo:'+b.action);return f.ownerPost('transfer-profile',b);
 }};
 const p=ui.ensureFirst([first,second]);
 await new Promise(r=>setImmediate(r));
 assert.equal(one('dialog'),null);
 finish({businessComplete:true,permitStatus:'none'});
 await ready(()=>one('dialog form')?.hidden===false);
 assert.deepEqual(calls,['done:status','todo:status','todo:read']);
 assert.equal(button.dataset.permitStatus,'none');
 assert.equal(other.dataset.permitStatus,'pending');
 one('[data-close]').onclick();await p;
 await ui.ensureFirst([first,second]);
 assert.equal(one('dialog'),null);
 assert.equal(calls.length,3);
});
test('a late status from a former work view cannot read another company or show a dialog',async()=>{
 const {ui,one,button}=screen(),calls=[];let release;
 const slow=ui.ensureFirst([{key:'former',button,request:b=>{
  calls.push(b.action);return new Promise(r=>{release=r;});
 }}]);
 await ui.ensure({key:'current',button,request:async()=>({businessComplete:true,permitStatus:'held'})});
 release({businessComplete:false,permitStatus:''});await slow;
 assert.equal(one('dialog'),null);
 assert.deepEqual(calls,['status']);
 assert.equal(button.dataset.permitStatus,'held');
});

test('leaving a vendor guide keeps the task but only an explicit resume reopens the same business',async t=>{
 const f=await registeredFixture();t.after(()=>f.close());await f.settings();
 const {ui,one,button,select,set,save}=screen(),calls=[],seen=[];
 const key='company:paused',request=b=>{calls.push(b.action);return f.ownerPost('transfer-profile',b)};
 const stop=ui.watch(key,state=>seen.push(state));
 const first=ui.ensure({key,request,button});
 await ready(()=>one('dialog form')?.hidden===false);
 one('[data-close]').onclick();assert.equal(await first,false);
 assert.equal(ui.progress(key).businessComplete,false);
 await ui.ensure({key,request,button});assert.equal(one('dialog'),null);
 const again=ui.ensure({key,request,button,resume:true});
 await ready(()=>one('dialog form')?.hidden===false);
 await ui.ensure({key,request,button,resume:true});
 assert.deepEqual(calls,['status','read','read']);
 select('none');set('address','가상시 가상구 새길 6');save();
 await ready(()=>one('dialog')===null);
 assert.equal(await again,true);
 assert.equal(ui.progress(key).continued,true);
 assert.equal(ui.progress(key).businessComplete,true);
 assert.equal(seen.at(-1).businessComplete,true);
 assert.doesNotMatch(JSON.stringify(seen),/가상시|name|registeredProfile|signature|phone/);
 stop();const total=seen.length;
 assert.equal(await ui.ensure({key,request,button,resume:true}),true);
 assert.equal(one('dialog'),null);assert.equal(seen.length,total);
});
test('a failed probe can be retried without opening a private form over an editor',async()=>{
 const {ui,one,button}=screen(),calls=[],key='event:retry';
 const request=async b=>{
   calls.push(b.action);assert.equal(b.action,'status');
   if(calls.length===1)throw new TypeError('offline');
   return {businessComplete:false,permitStatus:''};
 };
 await ui.ensure({key,request,button});
 assert.equal(ui.progress(key).retry,true);assert.equal(button.dataset.permitStatus,'retry');
 const editor=button.ownerDocument.createElement('dialog');button.after(editor);editor.showModal();
 await ui.ensure({key,button,request,resume:true});
 assert.deepEqual(calls,['status','status']);assert.equal(ui.progress(key).businessComplete,false);
 assert.equal(one('dialog.vendor-transfer-profile'),null);
 editor.remove();await ui.ensure({key,request,button,resume:true,active:()=>false});
 assert.deepEqual(calls,['status','status']);assert.equal(one('dialog'),null);
});
test('a slow incomplete status cannot undo a more recent manual registration',async t=>{
 const f=await registeredFixture();t.after(()=>f.close());await f.settings();
 const {ui,one,button,select,set,save}=screen();
 let finish;
 const key='owner:slow',request=b=>b.action==='status'?new Promise(r=>{finish=r}):f.ownerPost('transfer-profile',b);
 const check=ui.ensure({key,request,button});
 button.onclick();await ready(()=>one('dialog form')?.hidden===false);
 select('none');set('address','가상동 나무로 2');save();
 await ready(()=>button.dataset.permitStatus==='none');
 one('[data-close]').onclick();
 finish({businessComplete:false,permitStatus:''});await check;
 assert.equal(ui.progress(key).businessComplete,true);
 assert.equal(button.dataset.permitStatus,'none');
 assert.equal(one('dialog'),null);
});
test('initially empty permit fields automatically clear the mirrored report errors before submitting the mobile guide',async()=>{
 const {ui,one,button,select,set}=screen();
 const data={businessComplete:false,permitStatus:'',profileOverrides:[],registeredProfile:{},profile:{},canSign:false};
 const started=ui.ensure({key:'new-company',button,request:async()=>data});
 await ready(()=>one('dialog form')?.hidden===false);
 select('held');
 assert.ok(one('#vtp-partyAddress').error);
 set('name','체험 업체');set('phone','01000000033');set('permitNumber','제2027-015호');
 set('address','가상시 양도로 34 2층');
 for(const field of ['Name','Phone','Address']){
  const source=one('#vtp-'+field.toLowerCase()),mirror=one('#vtp-party'+field);
  assert.equal(mirror.value,source.value);
  assert.equal(mirror.error,'',field+' must be valid before the submit event');
 }
 set('partyPhone','01000000077');set('phone','01000000088');
 assert.equal(one('#vtp-partyPhone').value,'01000000077');
 assert.equal(one('[data-report-state]').textContent,'별도 입력');
 one('[data-report-reset]').onclick();
 assert.equal(one('#vtp-partyPhone').value,'01000000088');
 assert.equal(one('[data-report-state]').textContent,'허가 정보와 같음');
 assert.match(one('#vtp-terms').textContent,/옹동2 홍보에 활용돼요/);
 select('none');
 assert.ok(one('#vtp-public-fields').hidden);
 assert.equal(one('#vtp-public-fields').textContent,'');
 one('[data-close]').onclick();await started;
});
