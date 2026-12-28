'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {parseHTML}=require('linkedom');
const source=name=>fs.readFileSync(require.resolve('../public/'+name+'.js'),'utf8');
function context(){
 let now=1;const events={},timers=new Set();
 const expired=[];
 const window={OngMobile:{e:String,state:()=>({guideExpired:k=>expired.push(k)})},addEventListener:(name,fn)=>events[name]=fn};
 const sandbox={window,Date:{now:()=>now},setTimeout:fn=>{timers.add(fn);return fn},clearTimeout:fn=>timers.delete(fn)};
 vm.runInNewContext(source('ong/guide'),sandbox);
 vm.runInNewContext(source('ong/profile'),sandbox);
 return {expired,guide:window.OngGuide,profile:window.OngProfile,events,timers,after:ms=>now+=ms};
}
test('a guide may be continued once in this document against the exact same approved revision',()=>{
 const {guide,events,timers,after}=context();
 const next=()=>{},hold=()=>guide.hold('company:alpha','rev0','street',next);
 hold();assert.equal(guide.paused('company:alpha'),'street');
 assert.equal(guide.paused('company:beta'),'');
 assert.equal(guide.take('company:alpha','rev0'),next);
 assert.equal(guide.take('company:alpha','rev0'),null);
 hold();assert.equal(guide.take('company:alpha','rev1'),null);assert.equal(guide.paused('company:alpha'),'');
 hold();assert.equal(guide.take('company:beta','rev0'),null);assert.equal(guide.paused('company:alpha'),'');
 hold();events.pagehide();assert.equal(guide.paused('company:alpha'),'');
 hold();after(15*60*1000);assert.equal(guide.take('company:alpha','rev0'),null);
 hold();guide.clearPause('other');assert.equal(guide.paused('company:alpha'),'street');
 guide.clearPause('company:alpha');assert.equal(timers.size,0);
 guide.hold('customer:one','','identity',next);assert.equal(guide.paused('customer:one'),'');
});
test('expiry retires the visible resume cue once, without exposing the paused form',()=>{
 const {guide,timers,expired}=context();
 guide.hold('shop:one','active','bank',()=>assert.fail('should not restore'));
 const timer=[...timers][0];
 timer();timer();
 assert.deepEqual(expired,['shop:one']);assert.equal(guide.paused('shop:one'),'');
 assert.equal(timers.size,0);
});
test('the shared progress meter continues through the actual outstanding payment and promotion steps',()=>{
 const {guide,profile}=context();
 const owner={role:'owner',phone:'01000000000'};
 const extra=profile.paymentCount(owner);
 assert.equal(extra,2);
 for(const n of [4,5,6]){
   const meter=guide.meter(n,4+extra);
   assert.match(meter,/aria-valuemax="6"/);
   assert.equal((meter.match(/class="filled"/g)||[]).length,n);
 }
 assert.equal(profile.paymentCount({...owner,role:'staff'}),0);
 assert.equal(profile.paymentCount({...owner,bankRegistered:true}),0);
 assert.equal(profile.paymentCount({...owner,bankRegistered:true,bankName:'은행'}),0);
 assert.equal(profile.paymentCount({...owner,instagramId:'cre',logoUrl:'/logo'}),1);
 assert.equal(profile.paymentCount({...owner,setupRequired:true,required:['contact']}),1);
});
test('only the latest fully paid buyer can have a pending filing task, including a failed status check',async()=>{
 const {window,document}=parseHTML('<html><body><div id="transfer-register"></div></body></html>');
 const panel=document.getElementById('transfer-register'),calls=[],changed=[];
 window.OngTrades={filingUpdated:data=>changed.push(data.renderId||data.channel.id)};
 const client={getRound:()=>'',request:(_,b)=>new Promise((yes,no)=>calls.push({b,yes,no}))};
 vm.runInNewContext(source('transfer-register'),{window,document});
 const render=(key,status='paid',extra={})=>window.CreoTransferRegister.mount(panel,{role:'buyer',client,
  data:{channel:{id:key},items:[{id:'a'},{id:'b'}],vendors:[{payment:{status:'paid'}},{payment:{status}}],...extra}});
 render('first','pending');render('first','paid',{readOnly:true});assert.equal(calls.length,0);
 render('first');render('first','paid',{items:[{id:'b'},{id:'a'}]});assert.equal(calls.length,1);
 render('second');assert.equal(calls.length,2);calls[0].yes({registered:true});
 calls[1].no(new TypeError('offline'));await new Promise(setImmediate);
 assert.equal(panel.dataset.registered,'retry');assert.deepEqual(changed,['second']);
 render('second');assert.equal(calls.length,2,'no automatic retry loop');
 render('third');calls[2].yes({registered:false});await new Promise(setImmediate);
 assert.equal(panel.dataset.registered,'no');assert.deepEqual(changed,['second','third']);
 render('none','paid',{items:[]});assert.equal(panel.hidden,true);assert.equal(panel.dataset.registered,undefined);
 render('again');render('again','paid',{renderId:'latest'});
 assert.equal(calls.length,4,'a re-render must not issue a second request');
 calls[3].yes({registered:false});await new Promise(setImmediate);
 assert.equal(changed.at(-1),'latest','report the completion to the active model');
 render('switch');render('switch','paid',{readOnly:true});
 calls[4].yes({registered:true});await new Promise(setImmediate);
 assert.equal(changed.at(-1),'latest');assert.equal(panel.dataset.registered,undefined);
 render('switch');assert.equal(calls.length,6);
 calls[5].yes({registered:true});await new Promise(setImmediate);
 assert.equal(panel.dataset.registered,'yes');
});
test('work guide resumes the right business when the first card is complete, unless one was explicitly selected',async()=>{
 const {window,document}=parseHTML('<html><body><button id="back"></button><button id="account"></button></body></html>');
 const rows=['첫 업체','다음 업체'].map((vendorName,index)=>({vendorName,index,kind:'national',companyId:'id'+index}));
 const statuses=[{businessComplete:true},{businessComplete:false,step:'street'}];
 const listeners=new Map(),clicked=[];
 const permitChecks=rows.map(({index})=>({key:'company:id'+index,index,active:()=>true,
  button:{isConnected:true,click:()=>clicked.push(index)}}));
 window.CreoVendorTransferProfile={
   progress:key=>statuses[Number(key.at(-1))],
   watch:(key,fn)=>{listeners.set(key,fn);return ()=>listeners.delete(key)}
 };
 const empty=()=>'';
 let view;
 window.OngMobile={e:String,page:v=>{view?.dispose();view=v},icon:empty,frameLead:empty,spot:empty,dot:empty,
  btn:(cmd,label)=>cmd+' '+label,chevron:'',cell:(head,sub)=>head+' '+sub};
 window.CreoVendorWork={ordered:()=>rows,upcoming:()=>[]};
 vm.runInNewContext(source('ong/access'),{window,document});
 const show=company=>window.OngAccess({screen:'work',company,state:{},permitChecks});
 show('');assert.match(view.body,/양도인 정보 이어서 입력 다음 업체/);
 await view.action('resume-filing');assert.deepEqual(clicked,[1]);
 statuses[1]={businessComplete:true};listeners.get(permitChecks[1].key)();
 assert.doesNotMatch(view.body,/resume-filing/);assert.equal(listeners.size,2);
 statuses[1]={businessComplete:false,step:'street'};
 show('id0');await view.action('resume-filing');assert.deepEqual(clicked,[1]);assert.equal(listeners.size,1);
 show('id1');assert.match(view.body,/resume-filing/);await view.action('resume-filing');
 assert.deepEqual(clicked,[1,1]);view.dispose();assert.equal(listeners.size,0);
});
test('a national vendor with no open round can finish onboarding without getting entry controls',async()=>{
 const {window,document}=parseHTML('<html><body></body></html>');
 const empty=()=>'',el=q=>document.querySelector(q);
 let view,watch,completed=false,opened=0,disposed=0;
 window.CreoVendorTransferProfile={
  watch:(key,handler)=>{watch=handler;return ()=>disposed++},
  progress:key=>key==='event:only'?{businessComplete:completed,step:completed?'':'street'}:undefined
 };
 window.CreoVendorTasks={vendorAgenda:()=>[],vendorBroadcasts:()=>[]};
 window.OngMobile={btn:(key,html)=>'<button>'+html+'</button>',e:String,dot:empty,
  page:next=>{view=next;document.body.innerHTML=view.body;return true},el,
  cell:(head,sub)=>head+' '+sub,row:empty,frameLead:empty,stageArt:empty,
  scheduleLink:empty,empty:String,profileStatus:empty,map:(a,fn)=>a.map(fn).join('')};
 const ctx={window,document,OngGuide:{cue:()=>({title:'신고 주소'})},location:{search:''},URLSearchParams};
 vm.runInNewContext(source('ong/entries'),ctx);vm.runInNewContext(source('ong/national'),ctx);
 window.OngNational.show({state:{vendor:{id:'1',name:'가상 업체'},now:'2027-01-30T00:00:00.000Z'},
  filingKey:()=>'event:only',resumeFiling:()=>{opened++}});
 assert.match(view.body,/아직 배정된 방송이 없어요/);
 assert.doesNotMatch(view.body,/개체 추가|출품 개체/);
 assert.match(el('#profile-hint').textContent,/양도인 정보 이어서 입력 신고 주소/);
 await view.action('setup');assert.equal(opened,1);
 completed=true;watch();assert.equal(el('#profile-hint').hidden,true);
 view.dispose();assert.equal(disposed,1);
});
