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
