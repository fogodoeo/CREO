'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../public/vendor-access.js'),'utf8');
const binding=source.slice(source.indexOf(' function bindProfile()'),source.indexOf(' function openEditor('));
function setup(){
 const calls=[],elements={'setup-bank-form':{isConnected:true},'setup-bank-name':{value:' 가상은행 '},'setup-bank-account':{value:' 000000 '},'setup-bank-holder':{value:' 가상 업체 '},'profile-logout':{},main:{classList:{remove(){}}}};
 const context={screen:'profile',profile:{role:'owner',setupRequired:true,revision:7,requests:[],members:[]},company:'company-one',$:id=>elements[id],bind(){},document:{querySelectorAll:()=>[]},form:(id,callback)=>{if(id==='setup-bank-form')context.submit=callback;},request:async(route,body)=>calls.push({route,body}),loadProfile:async()=>{calls.push('reload');context.profile.setupRequired=false;},navigate:async section=>calls.push(section)};
 const notices=[];context.window={CreoVendorShell:{showSeason:(company,profile)=>notices.push({company,profile})}};
 vm.runInNewContext(binding+'\nbindProfile()',context);return {context,calls,elements,notices};
}
test('required bank save reloads authoritative profile before opening the company broadcast',async()=>{
 const f=setup();assert.equal(f.notices.length,1);assert.equal(f.notices[0].company,'company-one');assert.equal(f.notices[0].profile.setupRequired,true);await f.context.submit();
 assert.equal(f.calls[0].route,'profile');assert.equal(f.calls[0].body.companyId,'company-one');assert.equal(f.calls[0].body.revision,7);assert.equal(f.calls[0].body.bankName,'가상은행');assert.equal(f.calls[0].body.bankAccount,'000000');
 assert.deepEqual(f.calls.slice(1),['reload','home']);
});
test('failed save keeps typed values and does not navigate; retry and remaining required contact are safe',async()=>{
 const f=setup();f.context.request=async()=>{throw Error('저장 실패');};await assert.rejects(f.context.submit(),/저장 실패/);
 assert.deepEqual(f.calls,[]);assert.equal(f.elements['setup-bank-account'].value,' 000000 ');
 f.context.request=async()=>f.calls.push('saved');f.context.loadProfile=async()=>f.calls.push('reload');
 await f.context.submit();assert.deepEqual(f.calls,['saved','reload']);
});
test('failed navigation leaves the saved profile available and never repeats the bank mutation itself',async()=>{
 const f=setup();f.context.navigate=async()=>{throw Error('연결 실패');};await assert.rejects(f.context.submit(),/연결 실패/);
 assert.equal(f.context.profile.setupRequired,false);assert.equal(f.calls.filter(c=>c?.route==='profile').length,1);assert.equal(f.calls[1],'reload');
});
test('leaving the setup form before its save returns never uploads a logo or changes the new selection',async()=>{
 for(const leave of [f=>{f.context.screen='work';},f=>{f.context.company='company-two';},f=>{f.elements['setup-bank-form'].isConnected=false;}]){
  const f=setup();
  f.context.window.OngProfile={selectedLogo:()=> 'image',attachLogo:()=>assert.fail('stale logo')};
  f.context.request=async(route,body)=>{f.calls.push([route,body.companyId,body.action]);leave(f);};
  await f.context.submit();
  assert.deepEqual(f.calls,[['profile','company-one','bank']]);
 }
});
test('logo uses a fresh revision and a failed upload does not submit the bank form again',async()=>{
 for(const failed of [false,true]){
  const f=setup();
  f.context.window.OngProfile={
    selectedLogo:form=>form===f.elements['setup-bank-form']?'image':'',
    attachLogo:async(data,expected,saved,send)=>{assert.equal(expected,'company-one');return send(data,saved.revision);}
  };
  f.context.error=msg=>f.calls.push(msg);
  f.context.request=async(route,body)=>{
    f.calls.push([route,body.action,body.companyId,body.revision,body.data]);
    if(route==='logo'&&failed)throw Object.assign(Error('conflict'),{status:409});
    return {id:body.companyId,revision:8};
  };
  await f.context.submit();
  assert.deepEqual(f.calls.slice(0,4),[
    ['profile','bank','company-one',7,undefined],['profile',undefined,'company-one',undefined,undefined],
    ['logo',undefined,'company-one',8,'image'],'reload'
  ]);
  assert.equal(f.calls.length,5);
  assert.match(f.calls[4],failed?/등록된 로고를 확인/:/^home$/);
 }
});
