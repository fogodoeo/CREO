'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),{parseHTML}=require('linkedom');
const model=require('../public/vendor-work-model');
const read=p=>fs.readFileSync(require.resolve('../public/'+p),'utf8');
const access=read('vendor-access.js'),entries=read('ong/entries.js'),app=read('ong/app.js');
const now='2027-01-01T00:00:00Z';
const clab={kind:'channel',name:'씨랩 노멀 특집',vendorName:'테스트',channelId:'clab-1',vendorId:'a',date:'2027-01-07',entriesOpen:true};
const other={...clab,name:'같은 날 첫 방송',channelId:'open',vendorId:'b'};
const national={kind:'national',companyId:'n',vendorName:'테스트',name:'전국크레자랑',
  broadcasts:[{date:'2027-01-04',region:'서울·인천'}],agenda:[{date:'2027-01-04',season:4}]};
const work={rows:[other,clab,national],now};
const route='?entryChannel=clab-1&entryVendor=a&entryDate=2027-01-07&notice=1';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function login(search,override={},memory=new Map(),slot=null){
 const {document}=parseHTML(read('vendor-access.html')),calls=[],opened=[];
 const state={available:true,authenticated:true,kakaoAvailable:true,phone:'01000000001',companies:[],requests:[],regions:[],
   participations:[clab,other],work,...override};
 const location={pathname:'/vendor-access.html',search,href:''};
 const context={document,location,URLSearchParams,AbortSignal,crypto:require('node:crypto'),clearTimeout,setTimeout,setInterval:()=>0,
   sessionStorage:{setItem:(k,v)=>memory.set(k,v),getItem:k=>memory.get(k)||null,removeItem:k=>memory.delete(k)},
   history:{replaceState:(_o,_t,url)=>{location.href=url}},
   window:{scrollTo(){},CreoVendorWork:model,OngScreens:{visit:href=>{opened.push(href);return true}}},
   fetch:async(url,opts)=>{
     const path=url.split('vendor-access/')[1];
     const input=opts.body?JSON.parse(opts.body):null;
     calls.push([path,input]);
     const data=path==='opening-request'&&slot?{connected:true,channelId:clab.channelId,vendorId:clab.vendorId}:
       path.startsWith('session')?{...state}:path==='select'?{token:'mock'}:path==='work'?work:
       path.startsWith('entry-invitation')?{slot}:path==='auctions'?{auctions:[]}:{};
     return {ok:true,json:async()=>data};
   }};
 const stub=access.slice(0,access.indexOf(" $('close-editor').onclick="));
 const boot=access.slice(access.lastIndexOf('  run(async()=>'),access.lastIndexOf('})();'));
 vm.runInNewContext(stub+'globalThis.ui={enter,boot:()=>{'+boot+'}};})();',context);
 return {ui:context.ui,calls,document,opened,location};
}
test('an invited seller returns from Kakao to the exact round without choosing a program',async()=>{
 const memory=new Map(),guest=login(route,{authenticated:false},memory);
 await guest.ui.enter();
 guest.document.getElementById('kakao-form').onsubmit();
 assert.ok(memory.has('vendor-pending-entry'));
 memory.set('creo-filing-return',JSON.stringify({code:'oldreceipt',until:Date.now()+60000}));
 const seller=login('?from=kakao',{},memory);
 seller.ui.boot();await tick();
 assert.equal(memory.has('vendor-pending-entry'),false);
 assert.equal(seller.opened.length,1);
 const page=new URL(seller.opened[0],'https://test.invalid');
 assert.equal(page.pathname,'/vendor-entries.html');
 assert.equal(page.searchParams.get('event'),clab.channelId);
 assert.equal(page.searchParams.get('date'),clab.date);
 assert.deepEqual(seller.calls.filter(([k])=>k==='select'),[['select',{channelId:'clab-1',vendorId:'a'}]]);
 assert.ok(!seller.calls.some(([k])=>k==='auctions'||k==='opening-request'));
});
test('closed, malformed and forwarded invitations never select a neighbouring assignment',async()=>{
 for(const link of [route.replace('01-07','01-08'),route+'&entryVendor=b',route.replace('Vendor=a','Vendor=other'),route.replace('clab-1','missing')]){
  const page=login(link);
  await page.ui.enter();
  assert.match(page.document.querySelector('h1').textContent,/출품할 수 없어요/);
  assert.equal(page.opened.length,0);
  assert.ok(page.calls.every(([,body])=>body===null));
 }
 const fresh=login(route,{participations:[]},new Map(),{id:'offered',name:'테스트',auction:'씨랩',date:'2027-01-07'});
 await fresh.ui.enter();
 assert.ok(fresh.document.getElementById('open-request'));
 assert.ok(fresh.calls.every(([,body])=>body===null));
});
test('first login retains the exact date after confirming an offered booth',async()=>{
 const page=login(route,{participations:[]},new Map(),{id:'offered',name:'테스트',auction:'씨랩',date:clab.date});
 await page.ui.enter();
 page.document.getElementById('open-request').onsubmit({preventDefault(){}});
 await tick();
 const params=new URL(page.location.href,'https://test.invalid').searchParams;
 assert.equal(params.get('event'),clab.channelId);
 assert.equal(params.get('date'),clab.date);
 assert.equal(params.get('section'),'entries');
 assert.equal(page.calls.filter(([k])=>k==='opening-request').length,1);
});
test('a removed regional date stays closed even with a newer date available',()=>{
 const options=[],dates=[];
 const window={OngMobile:{row:()=>'',empty:s=>s,scheduleLink:()=>''},OngEntries:{show:x=>options.push(x)},
   CreoVendorTasks:{vendorAgenda:()=>national.agenda,vendorBroadcasts:()=>national.broadcasts},
   OngScreens:{bookingDate:d=>dates.push(d)},CreoVendorWork:model};
 vm.runInNewContext(read('ong/national.js'),{window,URLSearchParams,location:{search:'?date=2026-12-23'}});
 window.OngNational.show({state:{vendor:{id:'n'},now}});
 assert.match(options[0].idle,/선택한 방송에 출품할 수 없어요/);
 assert.equal(options[0].event.entriesOpen,false);
 assert.equal(dates[0],undefined);
});
test('a moved date cannot start a draft or request media using stale preloaded data',async()=>{
 const window={};
 vm.runInNewContext(read('vendor-entry-api.js'),{window,URLSearchParams,location:{
   search:'?event=clab-1&section=entries&date=2027-01-07&token=test',pathname:'/vendor-entries.html'}});
 const changed={state:{channelId:'clab-1',events:[{id:'clab-1',date:'2027-01-08'}]}};
 await assert.rejects(window.EntryPreviewStore.read(changed),err=>err.roundChanged===true);
});
test('the operator copies a public invitation without any of the current credentials',()=>{
 const workspace=read('channel-workspace.html');
 const fn=workspace.slice(workspace.indexOf('function entryInviteUrl(')).split('\n}')[0]+'\n}';
 const make=vm.runInNewContext('('+fn+')',{URL,location:new URL('https://example.invalid/admin?token=private')});
 const href=make({id:'future-auction',shippingDefaults:{deliverySchedule:{auctionDate:clab.date}}},'store-id');
 assert.equal(href,'https://example.invalid/vendor-access.html?entryChannel=future-auction&entryVendor=store-id&entryDate=2027-01-07&notice=1');
 assert.equal(make({id:'national-cre'},'n'),'https://example.invalid/vendor-access.html?company=n&notice=1');
});
test('round typography retains the distinguishing words after dates without duplicating the day',()=>{
 const helpers=app.slice(app.indexOf(' const day=d=>'),app.indexOf(' const tel=p=>'));
 const {entryRound,entryRow}=vm.runInNewContext(helpers+'\n;({entryRound,entryRow})',{
  btn:(_cmd,html)=>html,cell:v=>v,e:v=>String(v).replace(/</g,'&lt;'),chevron:''
 });
 assert.equal(entryRound({...clab,name:'씨랩 2027-01-07 (목) 노멀 특집'}).label,'1월 7일(목) 씨랩 노멀 특집');
 assert.equal(entryRound({name:'RTB 1월 5일 열성모프 특집',date:'2027-01-05'}).label,'1월 5일(화) RTB 열성모프 특집');
 assert.equal(entryRound({name:'신규 초대전'}).when,'날짜 미정');
 assert.doesNotMatch(entryRow('test',{...other,name:'<img> 비공개'}),/<img>/);
});
function picker({code='',rows=work.rows,select,session}={}){
 const {document}=parseHTML('<html><body><dialog id="drawer"></dialog></body></html>');
 const drawer=document.querySelector('#drawer'),calls=[],visited=[];
 const u={sheet:(_name,body)=>{drawer.open=true;drawer.innerHTML=body},closeSheet:()=>{drawer.open=false},
  entryRow:(cmd,r,detail,active)=>'<button data-id="'+cmd+'" aria-current="'+active+'">'+r.name+'</button>',empty:s=>s};
 const global={window:{EntryPreviewStore:{live:true,token:'va1.test',code},CreoVendorWork:model,OngScreens:{visit:href=>{visited.push(href);return true}}},
  location:{search:''},URLSearchParams,AbortSignal,el:s=>document.querySelector(s),map:(a,fn)=>a.map(fn).join(''),row:()=>'',u,
  fetch:async(url,opts)=>{
    const body=opts.body&&JSON.parse(opts.body);calls.push({url,body});
    const data=body?await (select?.(body)||{token:'mock',...body}):await (session?.()||{authenticated:true,work:{rows,now},csrfToken:'mock'});
    return {ok:true,json:async()=>data};
  }};
 const create=vm.runInNewContext(entries.slice(entries.indexOf(' function roundPicker('),entries.indexOf(' function formatWeight('))+'\nroundPicker',global);
 const choose=create({scope:'a',event:{id:'clab-1',date:clab.date}});
 return {drawer,calls,visited,choose,open:async()=>{choose('dock:dates');await tick()},
   pick:index=>{const cmd='choose-round:'+index;choose(cmd,drawer.querySelector('[data-id="'+cmd+'"]'))}};
}
test('the switcher excludes shared codes, checks membership, handles repeat taps and keeps a selected date',async()=>{
 const shared=picker({code:'shared'});assert.equal(shared.choose,null);assert.equal(shared.calls.length,0);
 const wrong=picker({rows:[other]});await wrong.open();assert.equal(wrong.drawer.querySelector('button'),null);
 const p=picker();await p.open();
 assert.equal(p.drawer.querySelector('[aria-current=true]').textContent,clab.name);
 p.pick(0);p.pick(0);await tick();
 assert.equal(p.calls.length,2);assert.deepEqual(p.calls[1].body,{id:'n'});
 assert.equal(p.visited.length,0,'reject a select response for a different company');
 const good=picker({select:()=>({token:'mock',companyId:'n'})});await good.open();
 good.pick(0);await tick();assert.equal(good.visited.length,1);
 assert.match(good.visited[0],/vendor-broadcast\.html.*portal=n.*date=2027-01-04/);
 const direct=picker();await direct.open();
 const option=[...direct.drawer.querySelectorAll('button')].find(b=>b.textContent===other.name);
 direct.choose(option.getAttribute('data-id'),option);await tick();
 assert.match(direct.visited[0],/vendor-entries\.html.*event=open.*date=2027-01-07/);
});
test('late replies cannot reopen a closed switcher or navigate away from another screen',async()=>{
 let resolve;
 const response=new Promise(done=>{resolve=done});
 const slow=picker({session:()=>response});await slow.open();slow.drawer.open=false;
 resolve({authenticated:true,work,csrfToken:'mock'});await tick();assert.equal(slow.drawer.open,false);
 const otherPage=picker({select:()=>new Promise(done=>{resolve=done})});
 await otherPage.open();otherPage.pick(0);otherPage.drawer.innerHTML='<p>다른 화면</p>';
 resolve({companyId:'n',token:'mock'});await tick();
 assert.equal(otherPage.visited.length,0);assert.equal(otherPage.drawer.textContent,'다른 화면');
});
