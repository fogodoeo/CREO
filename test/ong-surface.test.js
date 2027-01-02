'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const read=name=>readFileSync(path.join(__dirname,'..','public',name),'utf8');
const app=read('ong/app.js');
function snippet(code,start,end,expression,globals={}){
 const a=code.indexOf(start), b=code.indexOf(end,a);
 assert.ok(a>=0 && b>a,start);
 return vm.runInNewContext(code.slice(a,b)+'\n;('+expression+')',globals);
}

test('mobile round header removes this date only, leaving series, location and other dates intact',()=>{
 const {day,roundDate,roundName}=snippet(app,'const day=','const tel=','{day,roundDate,roundName}');
 const date='2027-01-04';
 assert.equal(day(date),'1.4 (월)');
 assert.equal(roundDate({key:'date:2027-01-04'}),date);
 assert.equal(roundName('전국크레자랑 시즌4 · 01/04 서울·인천 · 2027-01-04',date),'전국크레자랑 시즌4 · 서울·인천');
 assert.equal(roundName('2027년 1월 4일(월)   서울·인천편',date),'서울·인천편');
 assert.equal(roundName('1.5 크레104 | RTB 시즌2',date),'1.5 크레104 | RTB 시즌2');
 assert.equal(roundName('2026.01.04 개인방송 1.4회',date),'2026.01.04 개인방송 1.4회');
 assert.equal(roundName('쭌이네 11.3 (화)',''),'쭌이네 11.3 (화)');
});

test('a matching item becomes the visible thumbnail without changing the order or total of the receipt',()=>{
 const norm=snippet(app,'const norm=','const daegu=','norm');
 const representative=snippet(read('ong/trade.js'),'function representative(','function receipt(','representative',{norm});
 const lines=[{code:'A01',morph:'릴리화이트'},{code:'A02',morph:'초초'},{code:'A021',morph:'레드'}];
 assert.equal(representative(lines,' A-02 '),1);
 assert.equal(representative(lines,'초초'),1);
 assert.equal(representative(lines,'a021'),2);
 assert.equal(representative(lines,'010-0000-0021'),0);
 assert.equal(representative(lines,''),0);
 assert.equal(representative(lines,undefined),0);
 assert.deepEqual(lines.map(l=>l.code),['A01','A02','A021']);
});
test('the station uses a fixed-size carrier mark on both sides, pickup uses the store logo only',()=>{
 const deliveryMark=snippet(app,'const deliveryMark=',"function compactSale(",'deliveryMark',{base:'/ong/'});
 assert.match(deliveryMark,/width="60" height="32".*dodosi\.webp/);
 const place=snippet(read('ong/trade.js'),'function place(','const sellerFace=','place',{
  u:{deliveryMark},e:v=>String(v).replaceAll('<','&lt;'),logo:({name,logo})=>name+'@'+logo
 });
 const x={destinationId:'parge',destinationType:'dodosi',pargeShop:'나뭇잎마을',pargeRegion:'서울'};
 const buyer=place({selection:x},{},false);
 assert.equal(buyer,place({},{destination:x},true));
 assert.ok(buyer.includes(deliveryMark));
 const pickup=place({selection:{destinationId:'shop'},destinations:[{id:'shop',type:'pickup',label:'크레용 대구본점 · 직수령',logoUrl:'store.webp'}]},{},false);
 assert.match(pickup,/크레용 대구본점@store\.webp/);
 assert.doesNotMatch(pickup,/도도시|직수령/);
 assert.equal(place({},{},false),'');
});

test('entry guide gives a single action for missing details or the first editable correction',()=>{
 const {profilePrompt,focusEntry}=snippet(read('ong/entries.js'),'function profilePrompt(','let term=','{profilePrompt,focusEntry}',{
  u:{stageArt:kind=>'['+kind+']'},cell:(a,b)=>a+(b||''),dot:()=>'',chevron:'',e:String,btn:(id,html)=>id+html
 });
 assert.match(profilePrompt({}),/\[identity\]연락처와 입금 계좌 등록/);
 assert.match(profilePrompt({phone:'010'}),/\[bank\]입금 계좌 등록/);
 assert.match(profilePrompt({bankName:'은행',bankHolder:'예금주',bankAccount:'00'}),/업체 연락처 등록/);
 const correction={status:'changes_requested',code:'A02'};
 const items=[{...correction,locked:true,code:'A01'},correction,{...correction,code:'A03'}];
 assert.match(focusEntry(items,{},false),/lot:1.*수정 요청 확인A02/);
 assert.doesNotMatch(focusEntry(items,{},false),/A03|A01/);
 for(const options of [[{ended:true},false],[{entriesOpen:false},false],[{},true]])assert.equal(focusEntry(items,...options),'');
});

test('a fullscreen transfer guide never inherits the bottom sheet height and padding',()=>{
 const css=read('ong/base.css');
 assert.match(css,/dialog\[open\]\[data-onboard\]\[data-fullscreen\]\{\s*[^}]*height:100dvh;[^}]*padding:0;/);
 const rules=css.split('}').filter(rule=>rule.includes('.transfer-register-dialog')&&rule.includes('dialog:is(')&&/max-height:94dvh|padding:12px 12px/.test(rule));
 assert.ok(rules.length>=2);
 for(const rule of rules)assert.ok(rule.includes(':not([data-fullscreen])'));
});

test('bank report and native confirmation inherit the same red palette, including links opened directly',()=>{
 const css=read('ong/base.css'),ui=read('ong/ui.css');
 for(const source of [css,read('ong/mobile.css')]){
  assert.match(source,/--od-key:#ce2341/);assert.match(source,/--od-key-ink:#b91d39/);
 }
 assert.match(read('ong/buyer.js'),/cta\('report:'\+id,'입금했어요'\)/);
 assert.match(ui,/\.cta,\.guide-fields button\.primary[^{]+\{background-color:var\(--od-key/);
 assert.match(css,/\.report-actions \[data-confirm\][^{]*:not\(:disabled\)\{\s*border:none;background:var\(--od-key\)/);
});

test('onboarding, navigation and the entry art share parsed sheets, with an ordinary link fallback',async()=>{
 let requests=0;
 class Sheet{async replace(text){this.text=text;return this}}
 const scope={CSSStyleSheet:Sheet};
 const apply=snippet(app,"const themeFiles=",'const styles=applyStyles(root)','applyStyles',{
  scope,CSSStyleSheet:Sheet,base:'/ong/',version:'test',
  fetch:async href=>{requests++;return {ok:true,headers:{get:()=>'text/css; charset=utf-8'},text:async()=>href}},
  document:{createElement:()=>({})}
 });
 const page={adoptedStyleSheets:[]},guide={adoptedStyleSheets:[]};
 await Promise.all([apply(page),apply(guide,['signature'])]);
 assert.equal(requests,3);
 assert.equal(page.adoptedStyleSheets[0],guide.adoptedStyleSheets[0]);
 assert.equal(guide.adoptedStyleSheets[2].text,'signature');
 assert.equal(page.adoptedStyleSheets.length,2);
 assert.match(app,/shadow\.adoptedStyleSheets=\[\.\.\.root\.adoptedStyleSheets\]/);
 const fallback=[];
 await apply({querySelector(){},insertBefore(link){fallback.push(link.href);link.onload()}},['signature']);
 assert.deepEqual(fallback,['/ong/mobile.css?v=test','/ong/ui.css?v=test','signature']);
 for(const file of ['mobile','ui'])assert.doesNotMatch(read('ong/'+file+'.css'),/@import\b|url\s*\(/);
});

test('all P2 title families keep the note, including its last line, right aligned',()=>{
 const css=read('broadcast-note-edge.css');
 for(const name of ['.broadcast-item-note','.native-note','.sig-note','.mob-note','.th-note'])assert.ok(css.includes(name));
 assert.match(css,/text-align:right!important;\s*text-align-last:right/);
 assert.match(css,/white-space:pre-line/);
 assert.match(read('auction-live.html'),/broadcast-note-edge\.css/);
});

function artKit(saveData=false){
 const window={navigator:{connection:{saveData}}};
 vm.runInNewContext(read('ong/symbols.js'),{window});
 return window.OngSymbols;
}
test('guide artwork is self-hosted, has a complete short animation, and uses a still in lists and data saver',()=>{
 const kit=artKit();
 for(const name of 'ong shop parcel bank waiting done link instagram calendar camera identity street review profile album inspect talk announce won'.split(' ')){
   const output=kit.guideSymbol(name);
   assert.ok(output.includes('prefers-reduced-motion: no-preference'));
   assert.ok(output.includes('/ong/media/3d/'+name+'-motion.webp'));
   const still=kit.guideSymbol(name,'row');
   assert.ok(still.includes('/ong/media/3d/'+name+'.webp'));
   assert.doesNotMatch(still,/-motion/);
   const file=suffix=>readFileSync(path.join(__dirname,'..','public','ong','media','3d',name+suffix+'.webp'));
   const seq=file('-motion'), first=file('');
   assert.ok(seq.length<280*1024&&first.length<16*1024);
   assert.equal(first.toString('ascii',8,12),'WEBP');
   assert.equal(first.indexOf('ANIM'),-1);
   assert.equal(seq.readUInt16LE(seq.indexOf('ANIM')+12),['waiting','link'].includes(name)?0:1);
   let frames=0,at=12;
   while(at<seq.length){
     if(seq.toString('ascii',at,at+4)==='ANMF')frames++;
     let len=seq.readUInt32LE(at+4);at+=8+len+(len%2);
   }
   assert.equal(at,seq.length);assert.equal(frames,32);
 }
 assert.doesNotMatch(artKit(true).guideSymbol('ong'),/-motion/);
 assert.doesNotMatch(kit.guideSymbol('../outside"'),/outside/);
 assert.match(kit.paymentSymbol('waiting',true),/media="not all"/);
});
test('contact, attachment and card actions use matching stills while functional navigation stays monochrome',()=>{
 const kit=artKit();
 for(const key of ['phone','text','photo','card','account','pin','plus','link','help','users','license']){
   const html=kit.spot(key);
   assert.doesNotMatch(html,/-motion|<svg/);
   const f=html.match(/src="\/(ong\/media\/3d\/[a-z]+\.webp)/)?.[1];assert.ok(f,key);
   assert.ok(readFileSync(path.join(__dirname,'..','public',f)).length<5200);
   assert.match(kit.ic(key),/^<svg/);
 }
 assert.match(kit.spot('right'),/^<svg/);
 const entry=read('ong/entry.css');
 assert.match(entry,/\.entry-photo-trigger,\.entry-photo-thumb-add\):has\(>\s*svg\)::before\s*\{[^}]*camera\.webp/);
 assert.match(entry,/\.entry-photo-trigger\):has\(img,canvas\)/);
});

test('only missing setup steps follow the transfer guide, never for another company or a staff account',()=>{
 const {steps,mayStart}=snippet(read('ong/profile.js'),'function setupSteps(','function firstPayment(','{steps:setupSteps,mayStart:autoPayment}');
 const p={phone:'010-0000-0000'},active={open:true,ready:true};
 assert.deepEqual([...steps(p)],['bank','instagram']);
 assert.deepEqual([...steps({})],['contact','bank','instagram']);
 assert.deepEqual([...steps({...p,instagramId:'myshop'})],['bank','logo']);
 assert.deepEqual([...steps({...p,logoUrl:'/logo.webp'})],['bank','instagram']);
 assert.deepEqual([...steps({...p,instagramId:'myshop',logoUrl:'/logo.webp'})],['bank']);
 assert.deepEqual([...steps({...p,bankRegistered:true})],[]);
 assert.deepEqual([...steps({...p,bankRegistered:true,bankName:'이미 등록',bankAccount:'',bankHolder:''})],['bankReview']);
 assert.deepEqual([...steps({...p,bankRegistered:true,bankName:'은행',bankAccount:'000000',bankHolder:'상호'})],[]);
 assert.deepEqual([...steps({...p,role:'staff',bankRegistered:true,bankName:'은행',bankAccount:'',bankHolder:''})],[]);
 assert.deepEqual([...steps({...p,bankName:'은행',bankAccount:'000000',bankHolder:'상호'})],[]);
 assert.deepEqual([...steps({...p,role:'staff'})],[]);
 assert.deepEqual([...steps({bankRegistered:true,instagramId:'shop'})],['contact','logo']);
 assert.equal(mayStart(p,active),true);
 for(const key of ['occupied','seen','editing','busy','portal'])assert.equal(mayStart(p,{...active,[key]:true}),false,key);
 for(const key of ['open','ready'])assert.equal(mayStart(p,{...active,[key]:false}),false,key);
 assert.equal(mayStart({...p,role:'staff'},active),false);
});
test('the optional promotion guide stays separate from required setup and follows only missing fields',()=>{
 const {promotionMissing}=require('../public/ong/instagram');
 const owner={role:'owner',id:'a',phone:'01000000000',bankRegistered:true};
 const {mayStart}=snippet(read('ong/profile.js'),'function setupSteps(','function firstPayment(','{mayStart:autoPayment}');
 assert.equal(mayStart(owner,{ready:true,open:true}),false);
 assert.deepEqual(promotionMissing(owner),['logo','instagram']);
 assert.deepEqual(promotionMissing({...owner,instagramId:'abc'}),['logo']);
 assert.deepEqual(promotionMissing({...owner,logoUrl:'/image'}),['instagram']);
 assert.deepEqual(promotionMissing({...owner,logoUrl:'/image',instagramId:'abc'}),[]);
 for(const v of [null,{...owner,role:'staff'},{...owner,canClaim:true}])assert.deepEqual(promotionMissing(v),[]);
});
test('logo upload uses the saved business revision, never a stale bank form or another vendor',async()=>{
 const save=snippet(read('ong/profile.js'),'async function attachLogo(','function setupSteps(','attachLogo');
 const calls=[],upload=(...args)=>calls.push(args);
 const saved={id:'a',directoryRevision:21};
 await save('','a',saved,upload);
 for(const v of [{...saved,id:'b'},{...saved,role:'staff'},{...saved,logoUrl:'/already-saved'},{id:'a'},null]){
   await assert.rejects(save('draft','a',v,upload));
 }
 assert.deepEqual(calls,[]);
 await save('logo','a',saved,upload);
 await save('other','b',{id:'b',revision:31},upload);
 assert.deepEqual(calls,[['logo',21],['other',31]]);
});
test('only the last selected logo can finish decoding, and removing a pending choice cancels it',()=>{
 const reads=[],images=[],form={};
 const nodes={input:{focus(){}},img:{removeAttribute(k){delete this[k]}},p:{},strong:{},button:{}};
 const block={isConnected:true,querySelector:key=>nodes[key]};
 class FileReader{ readAsDataURL(file){this.result=file.name;reads.push(this)} }
 class Image{ constructor(){images.push(this)} }
 const {pick,value}=snippet(read('ong/profile.js'),'const drafts=new WeakMap','async function attachLogo(',
   '{pick:logoPicker,value:selectedLogo}',{document:{createElement:()=>block},ic:()=>'',FileReader,Image});
 pick(form,()=>{});
 const choose=(name,size=2048)=>{nodes.input.files=[{type:'image/png',name,size}];nodes.input.onchange()};
 choose('first');reads[0].onload();
 assert.throws(()=>value(form),/사진을 읽고/);
 choose('second');reads[1].onload();images[1].onload();
 images[0].onload();reads[0].onerror();
 assert.equal(value(form),'second');assert.equal(nodes.img.src,'second');assert.equal(value({}),'');
 choose('third');nodes.button.onclick();reads[2].onload();
 assert.equal(value(form),'');assert.equal(nodes.img.hidden,true);assert.equal(images.length,2);
 choose('large',5*1024*1024+1);assert.equal(reads.length,3);assert.match(nodes.p.textContent,/5MB/);
 choose('invalid');reads[3].onload();images[2].onerror();assert.equal(value(form),'');assert.match(nodes.p.textContent,/다른 사진/);
});
test('a real login is separate from the public mock carousel and the persistence preference precedes both buttons',()=>{
 const access=read('ong/access.js');
 const art=snippet(access,'function welcomeArt(','function forms(','welcomeArt',{
  window:{OngSymbols:{reducedData:()=>false}},btn:()=>'',u:{ic:()=>'',spot:()=>'',stageArt:()=>''}
 })();
 assert.match(art,/aria-hidden="true"/);assert.match(art,/홈.*출품.*판매내역/);
 assert.doesNotMatch(art,/010-|[가-힣]+은행|\/api\/|[?&]token=/);
 assert.match(access,/bottom:remember\+\(kakaoReady/);
 assert.match(access,/gate:login'[\s\S]*?gate:phone'/);
});
test('entering login animates the new content without fading or sliding the shared mark again',()=>{
 const css=read('ong/mobile.css');
 const enter=css.match(/([^{}]+)\{animation:guide-enter\b/)[1].trim();
 const {document}=require('linkedom').parseHTML('<html><body></body></html>');
 const pane=document.createElement('section');
 pane.className='guide-pane door-login';
 pane.innerHTML='<div class="guide-content"><div class="od-ribbon"></div><span class="art-ong"></span><h1>옹동2</h1><p class="guide-sub">업체 로그인</p></div>';
 document.body.append(pane);
 assert.deepEqual([...pane.querySelectorAll(enter)].map(el=>el.className),['od-ribbon','guide-sub']);
 pane.classList.remove('door-login');
 assert.deepEqual([...pane.querySelectorAll(enter)].map(el=>el.className),['guide-content']);
});
test('a checkout warning is limited to the affected seller for the current report',()=>{
 const hint=snippet(read('ong/buyer.js'),'function reportHint(','function receipt(','reportHint');
 const state={warning:true,vendorKey:'one',hint:'알림이 보류됐어요.'};
 assert.equal(hint(state,'one',false),state.hint);
 assert.equal(hint(state,'two',false),'');
 assert.equal(hint(state,'one',true),'');
 assert.equal(hint({...state,warning:false},'one',false),'');
 assert.equal(hint(null,'one',false),'');
});
test('going back from phone login preserves the tab preference for either sign-in option',()=>{
 const source=read('vendor-access.js');

 const from=source.indexOf('login:()=>'),to=source.indexOf('phone:()=>',from);
 const template=source.slice(from,to).trim().replace(/,$/,'');
 const render=(value,kakaoAvailable=true)=>vm.runInNewContext('({'+template+'}).login()',{
    state:{kakaoAvailable,smsAvailable:true},q:new URLSearchParams(),action:()=>'',heading:()=>'',
    sessionStorage:{getItem:key=>key==='vendor-remember'?value:null}
 });
 for(const kakao of [true,false]){
   assert.match(render(null,kakao),/id="remember"[^>]* checked/);
   assert.match(render('true',kakao),/id="remember"[^>]* checked/);
   assert.doesNotMatch(render('false',kakao),/id="remember"[^>]*checked/);
 }
});
test('a failed animated guide switches to its local still once without taking over a photo',()=>{
 const kit=artKit(),src={remove(){removed++;source=null}};
 let removed=0,source=src;
 const image={closest:k=>k==='.od-figurine'?{querySelector:()=>source}:null};
 assert.equal(kit.retryStill(image),true);
 assert.equal(kit.retryStill(image),false);
 assert.equal(removed,1);
 assert.equal(kit.retryStill({closest:()=>null}),false);
});
test('buyer home keeps the winning amount in the tappable lot summary without a detached footer',()=>{
 const pick=snippet(read('ong/buyer.js'),'function pick(c)','function methods(','pick',{
  $:()=>({hidden:true}),dot:()=>'',empty:()=>'',map:(a,fn)=>a.map(fn).join(''),
  pair:(k,v)=>k+' '+v,headline:()=>'',btn:(key,html)=>'<button data-cmd="'+key+'">'+html+'</button>',
  cell:(title,sub)=>title+' '+sub,small:v=>v,e:String,chevron:'',won:n=>Number(n).toLocaleString('ko-KR')+'원'
 });
 const testPick=totals=>pick({state:{},current:[{},{}],data:{totals,items:[{soldAmount:'365000'},{soldAmount:210000},{soldAmount:200000}]}});
 for(const totals of [undefined,{auctionAmount:775000,shippingAmount:28000,total:803000}]){
   const result=testPick(totals);
   assert.equal(result.bottom,undefined);
   assert.match(result.body,/<button data-cmd="dock:list">[^]*낙찰가 합계[^]*2곳 3마리[^]*775,000원[^]*<\/button>/);
   assert.doesNotMatch(result.body,/803,000원/);
   assert.equal(result.body.match(/3마리/g).length,1);
 }
 assert.match(testPick({auctionAmount:0}).body,/>0원</);
});
test('a chat list counts unread messages without repeating a speech icon for every seller',()=>{
 const render=snippet(read('ong/talk.js'),'function rowFor(','function results(','rowFor',{
  e:String,date:()=>'1.4',logo:()=>'<logo>',photo:()=>'<photo>',when:()=> '10:30',
  btn:(cmd,body)=>body,u:{spot:()=>'<emoji>',roundName:()=>'방송'},roundDate:()=>'',
 });
 const r={v:{name:'업체'},lines:[{code:'A01'}],d:{round:{name:'방송'}}};
 for(const shop of [true,false])for(const unread of [0,1,2,21,124]){
   const html=render({r,v:{open:true,count:unread,lastAt:unread?1:0,unread}},shop);
   assert.doesNotMatch(html,/<emoji>/);
   if(!unread)assert.doesNotMatch(html,/unread-mark|room-tail/);
   else {
     assert.ok(html.includes('안 읽은 메시지 '+unread+'개'));
     assert.ok(html.includes('>'+(unread>99?'99+':unread)+'</span>'));
   }
 }
 const seller=snippet(read('ong/trade.js'),'const sellerFace=','function rowsFor(','sellerFace',{
   btn:(cmd,body,cls,attrs)=>[cmd,body,attrs],logo:()=>'<logo>',e:String,cell:v=>v,u:{spot:()=>'<emoji>'}
 });
 const [cmd,body,attrs]=seller({name:'업체'},'2');
 assert.deepEqual([cmd,body],['contact:2','<logo>업체']);assert.match(attrs,/업체 연락하기/);
});

test('a chat deep link opens only the matching authorized room once and ignores foreign or malformed targets',()=>{
 const parse=snippet(read('ong/talk.js'),'function notificationTarget(','const takeNotification=', 'notificationTarget',{
   URLSearchParams,roomOf:r=>r.room
 });
 const id='ab'.repeat(32),rows=[{room:{id:'1'.repeat(64)}},{},{room:{id}}];
 const linked=parse({hash:'#chat',search:'?thread='+id+'&code=test'});
 assert.equal(linked(rows),rows[2]);
 assert.equal(linked(rows),undefined);
 for(const search of ['?thread=short','?thread='+id+'&thread='+id,'?thread='+'c'.repeat(64),'?code=test']){
   assert.equal(parse({hash:'#chat',search})(rows),undefined);
 }
 assert.equal(parse({hash:'#items',search:'?thread='+id})(rows),undefined);
});

test('chat counters stay in sync across the page and the open conversation, including after an acknowledgement',()=>{
 function nav(){
   return {counter:null,label:'',
     querySelector(sel){
       if(sel==='.frame-counter')return this.counter;
       if(sel==='.nav-icon')return {insertAdjacentHTML:(_,html)=>{
         this.counter={textContent:html.match(/>([^<]+)</)[1],remove:()=>{this.counter=null}};
       }};
     },
     setAttribute(k,v){assert.equal(k,'aria-label');this.label=v}
   };
 }
 const tabs={'#drawer':nav(),'#journey':nav()};
 let value=0;
 const update=snippet(read('ong/talk.js'),'function badge(','function filterLine(','badge',{
   unread:()=>value,el:selector=>tabs[selector.split(' ')[0]]
 });
 for(const n of [0,1,2,1,0,104,0]){
   value=n;update();
   for(const b of Object.values(tabs)){
     assert.equal(b.counter?.textContent,n>99?'99+':n?String(n):undefined);
     assert.equal(b.label,n?'대화 미확인 '+n+'건':'대화');
   }
 }
});

test('chat header inspections do not leave the thread or dispatch a different checkout route',()=>{
 const js=read('ong/talk.js'),events=[];
 const button={},r={id:'first'},active={r,c:{showPhoto:(record,i,target,noPhoto)=>{
   assert.equal(record,r);assert.equal(target,button);events.push('lot '+i);if(i===2)noPhoto();
 }},receipt:{open:true,close:()=>events.push('dismiss')}};
 const action=snippet(js,'function action(cmd','function reset(','action',{
   active,alive:x=>x===active,showReceipt:(x,b)=>{assert.equal(b,button);assert.equal(x,active);events.push('receipt')},
   leave:()=>assert.fail('a preview closed the chat')
 });
 for(const command of ['chat-lot','chat-deal','chat-item:1','chat-item:2','chat-dismiss'])action(command,button,{});
 assert.deepEqual(events,['lot 0','receipt','lot 1','lot 2','receipt','dismiss']);
 assert.doesNotMatch(js,/chat-help|quick-help/);
 const hidden=snippet(js,'const obscured=','function scheduleSeen(','obscured',{el:sel=>sel.includes('.od-room-receipt[open]')});
 assert.equal(hidden(),true);
});

test('room receipts show only relevant instructions and do not treat an unselected delivery as free',()=>{
 const render=snippet(read('ong/talk.js'),'function receiptBody(','function showReceipt(','receiptBody',{
   won:String,e:String,u:{pair:(a,b)=>a+' '+b},cta:()=>'<manage>'
 });
 const c={paid:()=>false,reported:()=>false,lots:()=>'<lot>',prices:()=>'배송비 32000'};
 const r={lines:[{}],v:{payment:{}},d:{},total:405000};
 assert.doesNotMatch(render(c,r),/배송비|확인 중|양수인|카드 결제/);
 r.d.submittedAt=1;r.label='카드 준비 중';r.v.payment.method='card';
 assert.match(render(c,r),/결제 링크/);
 c.reported=()=>true;
 assert.match(render(c,r),/방송 중/);
 c.paid=()=>true;
 assert.doesNotMatch(render(c,r),/결제 링크|방송 중/);
 c.shop=true;r.stage='action';
 assert.match(render(c,r),/<manage>/);
});

test('tab destinations load their theme before rendering and release the startup cover on failure',()=>{
 for(const file of ['vendor-access','vendor-entries','vendor-broadcast','vendor-checkout','buyer-shipping']){
   const head=read(file+'.html').split('</head>')[0];
   assert.match(head,/data-ong-boot/);
   for(const name of ['mobile','ui'])assert.ok(head.includes('/ong/'+name+'.css?v='));
   assert.ok(head.includes('/ong/base.css?v='));
 }
 const css=read('ong/pages.css');
 assert.match(css,/scripting:enabled/);
 assert.match(css,/od-native-ready/);
 assert.match(css,/data-ong-boot.*role=alert.*dialog\[open\]/);
 assert.equal((app.match(/removeAttribute\('data-ong-boot'\)/g)||[]).length,2);
});

test('shop information goes straight to the named business while switching and linking stay in the header',async()=>{
 const calls=[],sheets=[];
 let screen;
 const list=[
  {kind:'channel',index:2,channelId:'rtb-1',vendorName:'체험 업체',name:'RTB',date:'2027-01-05'},
  {kind:'national',index:0,companyId:'a',vendorName:'한강크레',name:'서울·인천',date:'2027-01-04'}
 ];
 const window={CreoVendorWork:{ordered:rows=>rows,upcoming:rows=>rows},OngMobile:{
  page:settings=>{screen=settings},sheet:(title,html)=>sheets.push([title,html]),closeSheet(){},
  icon:()=>'',frameLead:name=>name,map:(arr,fn)=>arr.map(fn).join(''),row:(...args)=>args.join(' '),
  entryRow:(cmd,r,detail)=>[cmd,r.date,r.name,detail].join(' '),
  roundDate:r=>r.date,roundName:s=>s,day:v=>v,norm:v=>v,scheduleLink:()=>'방송 일정과 발송 안내'
 }};
 vm.runInNewContext(read('ong/access.js'),{window,document:{getElementById:()=>({hidden:true})}});
 const visit=company=>window.OngAccess({screen:'work',state:{},company,workRows:list,run:f=>f(),openWorkRow:(...args)=>calls.push(args)});
 visit('a');
 assert.equal(screen.name,'한강크레');assert.equal(screen.switchShop,true);
 assert.match(screen.body,/방송 일정과 발송 안내/);
 assert.doesNotMatch(screen.body,/다른 경매 참가|방송별 메뉴|다른 업체 연결|계정 관리|로그아웃/);
 await screen.action('dock:me');
 assert.deepEqual(calls,[[0,'profile',null,false]]);assert.equal(sheets.length,0);
 await screen.action('dock:shop');
 assert.match(sheets[0][1],/한강크레/);assert.match(sheets[0][1],/다른 업체 연결/);
 await screen.action('pick:me:2');assert.deepEqual(calls[1],[2,'profile',null,false]);
 visit(null);await screen.action('dock:me');assert.deepEqual(calls[2],[2,'profile',null,false]);
 list[1].setupRequired=true;
 visit('a');await screen.action('dock:me');assert.equal(calls[3][1],'setup');
});

test('mobile home and company settings reserve the same width even under the legacy national shell',()=>{
 assert.match(read('ong/base.css'),/html:root:is\(\[data-ong-boot\],\[data-ong-ui\]\)\s*\{\s*scrollbar-gutter:\s*auto/);
});
test('a contact summary shows each distinct number once while preserving role and privacy',()=>{
 const {contactLabel,filingLabel}=snippet(read('ong/profile.js'),'const phoneDigits=', 'function index(', '{contactLabel,filingLabel}',{scope:{}});
 const alert='010-0000-0001',inquiry='010-0000-0002';
 assert.equal(contactLabel({inquiryPhoneMode:'shared'},alert),'알림 번호 사용');
 assert.equal(contactLabel({inquiryPhone:'01000000001'},alert),'알림 번호와 같음');
 assert.equal(contactLabel({inquiryPhone:''},alert),'비공개');
 assert.equal(contactLabel({inquiryPhone:inquiry},alert),inquiry);
 assert.equal(filingLabel({businessComplete:true,phone:'01000000002'},alert,inquiry),'문의 번호와 같음');
 assert.equal(filingLabel({businessComplete:false,phone:inquiry},alert,inquiry),'확인 필요');
 assert.equal(filingLabel({businessComplete:true,phone:'01000000001'},alert,alert),'알림 번호와 같음');
});
