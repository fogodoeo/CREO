'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
const Home=require('../public/operator-home-model'),Shell=require('../public/operator-shell-model');
const channels=['round-a','round-b'].map((id,i)=>({id,name:'전크자 '+i,status:'active',dataAdapter:'platform',nationalRound:{parentId:'national-cre',date:'2026-11-'+(23+i*2)},shippingDefaults:{enabledCarriers:['dodosi','parge']}}));
const rounds=channels.map(c=>({channelId:c.id,name:c.name,familyId:Home.family(c),date:c.nationalRound.date,status:'active'}));
async function page(path='/dodosi-dispatch.html',fail=false,mobile=false){
 const {document,window}=parseHTML('<html><head></head><body><creo-operator-pipeline></creo-operator-pipeline><main><a id="back">배송 관리로</a><h1>원래 배송 화면</h1><form id="sender-form"><input id="sender-name" value="보내는 분"></form><table id="rows"><tbody><tr><td>받는 분</td></tr></tbody></table></main></body></html>');
 window.parent=window;window.matchMedia=query=>({matches:query.includes('max-width')&&mobile,addEventListener(){}});window.confirm=()=>false;
 const moves=[],reads=[],location={pathname:path,search:'?channel=round-a',assign:url=>moves.push(url)};
 const main=document.querySelector('main'),rows=document.getElementById('rows');
 const sandbox={document,window,location,URLSearchParams,CreoPlatform:{escapeHtml:HomeText,api:async route=>{reads.push(route);if(fail)throw Error('offline');return{channels,rounds,activeChannelId:'round-b'};}},CreoOperatorHome:Home,CreoOperatorShell:Shell};
 vm.runInNewContext(fs.readFileSync(require.resolve('../public/operator-native-shell'),'utf8'),sandbox);
 document.dispatchEvent(new window.CustomEvent('creo:native-operator-ready'));document.dispatchEvent(new window.CustomEvent('creo:native-operator-ready'));await new Promise(setImmediate);
 for(const select of document.querySelectorAll('select'))Object.defineProperty(select,'value',{value:select.querySelector('option[selected]')?.getAttribute('value')||'',writable:true});
 return{document,window,moves,reads,main,rows,$:id=>document.getElementById(id)};
}
function HomeText(s){return String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');}
test('Dodosi mounts shared chrome once, keeps its top-level form and the explicitly selected round',async()=>{
 const p=await page();assert.equal(p.document.querySelectorAll('#native-operator-shell').length,1);
 assert.equal(p.document.querySelector('#native-work>main'),p.main);assert.equal(p.$('rows'),p.rows);assert.equal(p.document.querySelector('iframe'),null);
 assert.equal(p.document.querySelector('.native-heading h1').textContent,'도도시 배송 입력');assert.equal(p.document.querySelector('.native-heading span').textContent,'전크자 0');
 assert.equal(p.$('native-scope').hidden,true);assert.equal(p.$('native-context-toggle').getAttribute('aria-expanded'),'false');p.$('native-context-toggle').click();assert.equal(p.$('native-scope').hidden,false);
 assert.equal(p.document.querySelectorAll('.native-displays a').length,4);for(const a of p.document.querySelectorAll('.native-displays a')){assert.equal(a.target,'_blank');assert.equal(new URL(a.href,'https://test').searchParams.get('event'),'round-a');}
 assert(p.reads.every(r=>r==='operation-rounds'));
 p.$('native-round').value='round-b';p.$('native-round').dispatchEvent(new p.window.Event('change'));assert.equal(p.moves[0],'/dodosi-dispatch.html?channel=round-b');
});
test('Parge remains Parge on round change; native failure leaves original page usable',async()=>{
 const p=await page('/parge-dispatch.html');assert.equal(p.document.querySelector('.native-heading h1').textContent,'파르게 운송 접수');p.$('native-round').value='round-b';p.$('native-round').dispatchEvent(new p.window.Event('change'));assert.equal(p.moves[0],'/parge-dispatch.html?channel=round-b');
 const failed=await page('/dodosi-dispatch.html',true);assert.equal(failed.$('native-operator-shell'),null);assert.equal(failed.document.querySelector('body>main'),failed.main);assert.equal(failed.$('rows'),failed.rows);
});
test('native navigation blocks during automation and retains unsaved sender edits after cancellation',async()=>{
 const p=await page(),state=detail=>p.document.dispatchEvent(new p.window.CustomEvent('creo:native-operator-state',{detail}));
 state({busy:true});p.$('native-round').value='round-b';p.$('native-round').dispatchEvent(new p.window.Event('change'));assert.equal(p.moves.length,0);assert.equal(p.$('native-round').value,'round-a');assert.equal(p.$('native-navigation-status').hidden,false);
 state({busy:false});p.$('sender-form').dispatchEvent(new p.window.Event('input'));p.$('native-round').value='round-b';p.$('native-round').dispatchEvent(new p.window.Event('change'));assert.equal(p.moves.length,0);assert.equal(p.$('native-round').value,'round-a');
 state({saved:true});p.$('native-round').value='round-b';p.$('native-round').dispatchEvent(new p.window.Event('change'));assert.equal(p.moves[0],'/dodosi-dispatch.html?channel=round-b');
});
test('Dodosi loads the common chrome models before its workflow',()=>{
 const html=fs.readFileSync(require.resolve('../public/dodosi-dispatch.html'),'utf8');assert(html.includes('/operator-native-shell.js'));assert(html.indexOf('/operator-shell-model.js')<html.indexOf('/operator-native-shell.js'));assert(html.indexOf('/operator-native-shell.js')<html.indexOf('/dodosi-workflow.js'));
});

test('native mobile shortcuts open direct mobile work without embedding or bypassing reservation guards',async()=>{
 const p=await page('/dodosi-dispatch.html',false,true);
 assert.equal(p.document.querySelector('.native-displays summary').textContent,'P1~P4');
 const vendors=p.document.querySelector('.native-sidebar a[href*="view=vendors"]'),shipping=p.document.querySelector('.native-sidebar a[href*="view=shipping"]');
 for(const a of [vendors,shipping]){const url=new URL(a.href,'https://test');assert.equal(url.pathname,a===vendors?'/main':'/operator-mobile.html');assert.equal(url.searchParams.get('channel'),'round-a');}
 assert.ok(p.document.querySelector('.native-task-nav a[href*="checkout-changes.html"][href*="mobile=1"]'));
 p.document.dispatchEvent(new p.window.CustomEvent('creo:native-operator-state',{detail:{busy:true}}));const click=new p.window.Event('click',{bubbles:true,cancelable:true});click.button=0;shipping.dispatchEvent(click);assert.equal(click.defaultPrevented,true);assert.equal(p.moves.length,0);
});
test('authenticated Dodosi keeps shared navigation available when shipment loading fails',async()=>{
 const {document,window}=parseHTML(fs.readFileSync(require.resolve('../public/dodosi-dispatch.html'),'utf8'));
 window.parent=window;window.matchMedia=()=>({matches:false,addEventListener(){}});window.getSelection=()=>null;
 const reads=[],location={pathname:'/dodosi-dispatch.html',search:'?channel=round-a'};
 const sandbox={document,window,location,URLSearchParams,setTimeout,clearTimeout,crypto:require('node:crypto').webcrypto,CreoPlatform:{verifyAdmin:async()=>true,escapeHtml:HomeText,api:async route=>{reads.push(route);if(route==='operation-rounds')return{channels,rounds,activeChannelId:'round-b'};throw Error('배송 목록을 불러오지 못했습니다. 새로고침해 주세요.');}},CreoOperatorHome:Home,CreoOperatorShell:Shell};
 vm.createContext(sandbox);for(const file of ['operator-native-shell.js','dodosi-workflow.js'])vm.runInContext(fs.readFileSync(require.resolve('../public/'+file),'utf8'),sandbox);await new Promise(setImmediate);
 assert(document.getElementById('native-operator-shell'));assert.equal(document.getElementById('app').hidden,false);assert.match(document.getElementById('error').textContent,/배송 목록을 불러오지 못했습니다/);
 assert(document.querySelector('.native-sidebar a[href*="view=shipping"]'));assert(reads.includes('operation-rounds'));assert.equal(document.querySelector('iframe'),null);
});
