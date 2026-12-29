'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../public/vendor-access.js'),'utf8');
const resume=source.slice(source.indexOf(' async function resumeFiling()'),source.indexOf(' async function navigate('));
const enter=resume+'\n'+source.slice(source.indexOf(' async function enter()'),source.indexOf(' async function loadProfile()'));
const choose=source.slice(source.indexOf(' async function chooseCompany('),source.indexOf(' function bind('));
async function landing(overrides={},search='',found=[]){
 const calls=[],context={URLSearchParams,crypto:require('node:crypto'),sessionStorage:{removeItem(){}},request:async()=>({companies:found}),state:{available:true,authenticated:true,channelLogin:true,phoneVerificationRequired:false,companies:[],requests:[],participations:[],...overrides},company:'company-a',q:new URLSearchParams(search),refresh:async()=>{},go:s=>calls.push(s),openWork:async()=>calls.push('work'),openDirectory:async()=>calls.push('directory'),openAuctions:async()=>calls.push('auctions'),navigate:async()=>calls.push('broadcast:'+context.company),loadProfile:async()=>calls.push('profile')};
 await vm.runInNewContext(enter+'\n'+choose+'\nenter()',context);return calls;
}
test('filing login resumes only an unexpired vendor item for the same owner at a fixed local URL',async()=>{
 const item={company:'c',code:'fixture-code',event:'sample',itemId:'one',round:'current',until:Date.now()+60000,url:'https://example.invalid/'};
 async function resumeAs(role,extra={}){
  const calls=[];
  await vm.runInNewContext(resume+'\nresumeFiling()',{
   URLSearchParams,q:new URLSearchParams('section=filing'),company:'c',state:{companies:[{id:'c',role}]},
   sessionStorage:{getItem:()=>JSON.stringify({...item,...extra}),removeItem:()=>calls.push('cleared')},
   location:{replace:url=>calls.push(url)},go:v=>calls.push(v)
  });
  return calls;
 }
 assert.deepEqual(await resumeAs('owner'),['cleared','/transfer-document.html?role=vendor&code=fixture-code&itemId=one&event=sample&round=current']);
 assert.deepEqual(await resumeAs('staff'),['filing-owner']);
 assert.deepEqual(await resumeAs('owner',{company:'other'}),[]);
 assert.deepEqual(await resumeAs('owner',{until:1}),['cleared']);
});
test('transfer profile sign-in returns to the requested company for an owner or approved staff only',async()=>{
 async function attempt(role,extra={},search='from=kakao'){
  const calls=[];
  await vm.runInNewContext(resume+'\nresumeFiling()',{
   URLSearchParams,q:new URLSearchParams(search),company:'c',screen:'profile',
   state:{companies:[{id:'different',role:'owner'},...role?[{id:'c',role,canClaim:role==='owner'}]:[]]},
   sessionStorage:{getItem:()=>JSON.stringify({company:'c',profile:true,until:Date.now()+60000,...extra}),removeItem:k=>calls.push(k)},
   go:v=>calls.push(v),request:async(route,body)=>calls.push(route+' '+body.id),
   loadProfile:async()=>calls.push('profile'),$:id=>({click:()=>calls.push(id)})
  });
  return calls;
 }
 const opened=['profile','creo-filing-return','edit-transfer-profile'];
 assert.deepEqual(await attempt('owner'),['claim c',...opened]);
 assert.deepEqual(await attempt('staff',{},'section=filing&company=c'),opened);
 assert.deepEqual(await attempt('pending'),['filing-member']);
 assert.deepEqual(await attempt(null),['filing-member']);
 assert.deepEqual(await attempt('staff',{company:'different'}),[]);
 assert.deepEqual(await attempt('staff',{until:1}),['creo-filing-return']);
 assert.deepEqual(await attempt('staff',{code:'fixture-code',itemId:'item'}),['filing-owner']);
});
test('channel-only transfer login uses the matching participation and opens the editor once',async()=>{
 const calls=[];
 await vm.runInNewContext(resume+'\nresumeFiling()',{
  URLSearchParams,q:new URLSearchParams('from=kakao'),state:{participations:[
   {channelId:'other',vendorId:'a'},{channelId:'rtb',vendorId:'b'},{channelId:'rtb',vendorId:'a'}]},
  sessionStorage:{getItem:()=>JSON.stringify({company:{channelId:'rtb',vendorId:'a'},profile:true,until:Date.now()+60000}),removeItem:()=>calls.push('clear')},
  request:async(route,{channelId,vendorId})=>{calls.push([route,channelId,vendorId]);return {token:'selected'};},
  window:{CreoVendorWork:{destination:(p,token,section)=>'/vendor-entries.html?'+[p.channelId,p.vendorId,token,section].join('-')}},
  location:{replace:url=>calls.push(url)}
 });
 assert.deepEqual(calls,[['select','rtb','a'],'clear','/vendor-entries.html?rtb-a-selected-profile#filing']);
});
test('common login opens the only authorized company broadcast directly',async()=>{
  assert.deepEqual(await landing({companies:[{id:'national-vendor'}]}),['broadcast:national-vendor']);
 assert.deepEqual(await landing(),['auctions']);
 assert.deepEqual(await landing({preregisteredOnly:true}),['auctions']);
});
test('channel return keeps the selected authorized company and rejects unrelated IDs',async()=>{
 assert.deepEqual(await landing({companies:[{id:'company-a'},{id:'b'}]},'?section=channels'),['channels']);
 assert.deepEqual(await landing({companies:[{id:'a'},{id:'b'}]},'?section=channels'),['companies']);
 assert.deepEqual(await landing({authenticated:false},'?section=channels'),['login']);
});
test('company selection refreshes missing membership and never accepts an unrelated ID',async()=>{
 const choose=source.slice(source.indexOf(' async function chooseCompany('),source.indexOf(' function bind('));
  const calls=[],context={sessionStorage:{removeItem(){}},q:new URLSearchParams(),state:{},company:'old',refresh:async()=>{context.state={authenticated:true,companies:[{id:'allowed'}]};calls.push('refresh');},go:s=>calls.push(s),navigate:async()=>calls.push('broadcast')};
 await vm.runInNewContext(choose+"\nchooseCompany('allowed')",context);
  assert.equal(context.company,'allowed');assert.deepEqual(calls,['refresh','broadcast']);
 calls.length=0;
 await assert.rejects(vm.runInNewContext(choose+"\nchooseCompany('unrelated')",context),/업체 연결/);
 assert.deepEqual(calls,['refresh']);assert.equal(context.company,'allowed');
});
test('entry checks the session once and presents two authorized companies before channel choice',async()=>{
 assert.deepEqual(await landing({companies:[{id:'doremi'},{id:'celeb'}]}),['companies']);
 assert.deepEqual(await landing({companies:[{id:'company-a'},{id:'celeb'}]},'?section=companies'),['companies']);
  const calls=[],context={sessionStorage:{removeItem(){}},q:new URLSearchParams(),state:{available:true,authenticated:true,companies:[{id:'doremi',canClaim:true}],requests:[]},company:'',refresh:async()=>calls.push('session'),request:async(route,body)=>calls.push(route+':'+body.id),go:s=>calls.push(s),openWork:async()=>calls.push('work'),navigate:async()=>calls.push('broadcast'),openDirectory:async()=>{},loadProfile:async()=>{}};
 await vm.runInNewContext(enter+'\n'+choose+'\nenter()',context);
  assert.deepEqual(calls,['session','work']);
 assert.equal(context.company,'');
 // The ordinary bootstrap must not make a session read before enter() does it.
 const bootstrap=source.slice(source.lastIndexOf('  run(async()=>'),source.lastIndexOf('})();'));
 assert.ok(bootstrap);
 const bootCalls=[],bootContext={q:new URLSearchParams(),run:work=>work(),refresh:async()=>bootCalls.push('session'),enter:async()=>bootCalls.push('enter')};
 await vm.runInNewContext(bootstrap,bootContext);assert.deepEqual(bootCalls,['enter']);
});
test('missing required info lands on profile, completed and staff companies open their own broadcast',async()=>{
 assert.deepEqual(await landing({companies:[{id:'company-a',setupRequired:true}]}),['profile']);
  assert.deepEqual(await landing({companies:[{id:'company-a',setupRequired:false,role:'staff'}]}),['broadcast:company-a']);
 assert.deepEqual(await landing({companies:[{id:'company-a',setupRequired:false}]},'?review=1'),['profile']);
});
test('common entry preserves required verification, staff approval and company/profile selection',async()=>{
 assert.deepEqual(await landing({authenticated:false}),['login']);
 assert.deepEqual(await landing({phoneVerificationRequired:true,companies:[{id:'company-a'}]}),['verify-required']);
 assert.deepEqual(await landing({requests:[{id:'pending-request'}]}),['pending']);
 assert.deepEqual(await landing({companies:[{id:'a'},{id:'b'}]}),['companies']);
 assert.deepEqual(await landing({companies:[{id:'company-a'}]},'?section=profile'),['profile']);
 assert.deepEqual(await landing({available:false}),['unavailable']);
});
test('a direct link to an unowned company offers initialization after authentication without granting membership',async()=>{
 for(const ownerSetup of ['direct','review']){
  const found=[{id:'company-a',name:'기존 업체',region:'대구·경북',ownerSetup}];
  assert.deepEqual(await landing({},'?company=company-a',found),['owner-setup']);
  assert.deepEqual(await landing({authenticated:false},'?company=company-a',found),['login']);
  assert.deepEqual(await landing({phoneVerificationRequired:true},'?company=company-a',found),['verify-required']);
 }
});
test('reload shows pending setup, rejection result, then the original company after approval',async()=>{
 assert.deepEqual(await landing({ownerSetups:[{companyId:'company-a',id:'pending'}]}),['owner-pending']);
 assert.deepEqual(await landing({requestResults:[{kind:'owner-setup',status:'rejected'}]}),['request-result']);
 assert.deepEqual(await landing({companies:[{id:'company-a',setupRequired:true}],ownerSetups:[]}),['profile']);
});

test('switching to a different business only changes the profile after authorization succeeds',async()=>{
 const open=source.slice(source.indexOf(' async function loadProfile()'),source.indexOf(' async function chooseCompany('));
 const pages=[],removed=[],context={sessionStorage:{removeItem:key=>removed.push(key)},company:'first',profile:{id:'first'},go:v=>pages.push(v),
   request:async(route,{companyId})=>{assert.equal(route,'profile');if(companyId==='unavailable')throw Error('no access');return {id:companyId}}};
 vm.runInNewContext(open,context);
 await assert.rejects(context.openProfileFor('unavailable'),/no access/);
 assert.equal(context.company,'first');assert.equal(context.profile.id,'first');assert.deepEqual(pages,[]);assert.deepEqual(removed,[]);
 await context.openProfileFor('next');assert.equal(context.company,'next');assert.equal(context.profile.id,'next');assert.deepEqual(removed,['vendor-setup-company']);
 await context.loadProfile();assert.equal(context.profile.id,'next');assert.deepEqual(pages,['profile','profile']);
});
