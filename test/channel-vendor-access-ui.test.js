'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
const html=fs.readFileSync(require.resolve('../public/channel-manager.html'),'utf8');
const script=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].find(m=>m[2].includes('function blankChannel()'))[2];
async function manager(mode='invite-only'){
 const {document,window}=parseHTML(html),writes=[];
 for(const select of document.querySelectorAll('select'))Object.defineProperty(select,'value',{value:select.querySelector('option[selected]')?.value||select.querySelector('option')?.value||'',writable:true});
 document.getElementById('channel-form').reportValidity=()=>true;
 let channels=[],version=7,fail=false;
 const platform={getAdmin:()=>'',escapeHtml:s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),api:async(path,options)=>{
  if(!options){assert.equal(path,'channels?includeArchived=1');return{version,channels:structuredClone(channels)}}
  const body=JSON.parse(options.body);writes.push({path,method:options.method,body});
  if(fail){fail=false;throw Error('저장 실패')}
  assert.equal(body.expectedVersion,version);version++;
  channels=[...channels.filter(c=>c.id!==body.channel.id),structuredClone(body.channel)];return{version};
 }};
 const context={document,window,location:{search:'?channel=rtb-1215'},history:{replaceState(){}},URLSearchParams,structuredClone,confirm:()=>true,setTimeout:()=>0,clearTimeout(){},CreoPlatform:platform,CreoBroadcastThemes:require('../public/broadcast-themes'),CreoBroadcastAtelierPresets:require('../public/broadcast-atelier-presets'),CreoBroadcastPalette:require('../public/broadcast-palette')};
 context.CreoBroadcastProfiles=require('../public/broadcast-profiles');
 vm.createContext(context);vm.runInContext(fs.readFileSync(require.resolve('../public/delivery-schedule-settings.js'),'utf8'),context);vm.runInContext(script,context);
 const channel=context.blankChannel();Object.assign(channel,{id:'rtb-1215',name:'RTB 특집',shortName:'RTB',vendorAccessMode:mode});if(mode===null)delete channel.vendorAccessMode;
 channel.broadcastDefaults.notice='기존 방송 안내';channel.broadcastDefaults.layoutPlacements={keep:{x:10,y:20}};
 channels=[channel];await context.load();
 return{document,context,writes,field:document.getElementById('vendor-access-mode'),failNext(){fail=true;}};
}
test('an unrelated channel edit preserves restricted vendor access and existing broadcast settings',async()=>{
 const m=await manager();assert.equal(m.field.value,'invite-only');
 assert.equal(m.document.querySelector('label[for="vendor-access-mode"]').textContent,'업체 참가');
 assert.equal(m.document.getElementById(m.field.getAttribute('aria-describedby')).textContent,'지정 업체만 선택하면 등록된 업체에게만 보여요.');
 m.document.getElementById('channel-name').value='RTB 이름 수정';assert.equal(await m.context.saveChannel(),true);
 assert.equal(m.writes.length,1);const {path,method,body}=m.writes[0];assert.equal(path,'channels/rtb-1215');assert.equal(method,'PUT');
 assert.equal(body.channel.vendorAccessMode,'invite-only');assert.equal(body.channel.broadcastDefaults.notice,'기존 방송 안내');assert.deepEqual(body.channel.broadcastDefaults.layoutPlacements,{keep:{x:10,y:20}});
 assert.equal(m.field.value,'invite-only','Reloaded saved channel retains restriction');
});
test('new channels default open and an explicit restriction survives template changes and creation',async()=>{
 const m=await manager();m.document.getElementById('new-channel').click();assert.equal(m.field.value,'open');
 m.field.value='invite-only';m.context.applyTemplate('minimal');assert.equal(m.field.value,'invite-only');
 assert.equal(await m.context.saveChannel(),true);assert.equal(m.writes[0].path,'channels');assert.equal(m.writes[0].method,'POST');assert.equal(m.writes[0].body.channel.vendorAccessMode,'invite-only');
});
test('legacy channels without access settings remain open when saved',async()=>{
 const m=await manager(null);assert.equal(m.field.value,'open');assert.equal(await m.context.saveChannel(),true);
 assert.equal(m.writes[0].body.channel.vendorAccessMode,'open');assert.equal(m.field.value,'open');
});
test('duplicate channels preserve participant restrictions without copying vendors',async()=>{
 const m=await manager();m.document.getElementById('duplicate').click();assert.equal(m.field.value,'invite-only');assert.equal(await m.context.saveChannel(),true);
 assert.equal(m.writes[0].path,'channels/rtb-1215/duplicate');assert.equal(m.writes[0].body.channel.vendorAccessMode,'invite-only');assert.equal(m.writes[0].body.copyVendors,false);
});
test('failed access changes keep the edited choice for retry and open remains an explicit choice',async()=>{
 const m=await manager();m.field.value='open';m.failNext();assert.equal(await m.context.saveChannel(),false);assert.equal(m.field.value,'open');
 assert.equal(m.writes[0].body.channel.vendorAccessMode,'open');assert.equal(await m.context.saveChannel(),true);assert.equal(m.writes[1].body.channel.vendorAccessMode,'open');assert.equal(m.field.value,'open');
});
test('new manager draft previews the series theme, preserves manual choice on rename and resets for the next new draft',async()=>{
 const {document,context,writes}=await manager();
 const field=id=>document.getElementById(id);
 const enter=(id,value)=>{field(id).value=value;field(id).dispatchEvent(new context.window.Event('input',{bubbles:true}));};
 const active=()=>document.querySelector('[data-channel-theme][aria-pressed="true"]')?.dataset.channelTheme;
 field('new-channel').click();
 enter('channel-id','rtb-20261215');
 assert.equal(active(),'material-rtb-signal');
 assert.match(field('series-theme-note').textContent,/RTB/);
 assert.ok(document.querySelector('a[href="/broadcast-background.html?theme=material-rtb-signal"]'));
 document.querySelector('[data-channel-theme="national-stage"]').click();
 enter('channel-name','RTB 열성가락');
 enter('schedule-date','2026-12-15');
 assert.equal(active(),'national-stage');
 assert.equal(await context.saveChannel(),true);
 assert.equal(writes[0].body.channel.broadcastTheme,'national-stage');
 field('new-channel').click();
 enter('channel-name','씨랩 12월 특집');
 assert.equal(active(),'clab-gallery');
});
