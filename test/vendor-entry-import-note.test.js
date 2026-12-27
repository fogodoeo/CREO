'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
const source=fs.readFileSync(require.resolve('../public/vendor-entry-app.js'),'utf8');
const importer=source.slice(source.indexOf('  function openImport('),source.indexOf('  async function addEntryPhotos('));
function setup({note='원문',pending=null,rtb=false}={}){
 const {document,window}=parseHTML('<dialog id="import-dialog"><form id="import-form"><input id="feedle-url" value="https://www.feedle.me/pet/example"></form><p id="import-error"></p><p id="import-progress"></p><button id="import-submit">가져오기</button><button id="import-close"></button></dialog>');
 window.HTMLElement.prototype.focus=function(){};
 const dialog=document.getElementById('import-dialog');dialog.showModal=()=>dialog.open=true;dialog.close=()=>dialog.open=false;
 let stored=[],images=0,metadata=0,next=0,fail=false,opened;
 const calls=[],info={sourceId:'source',sourceUrl:'https://www.feedle.me/pet/example',species:'크레스티드 게코',note,morph:'릴리',photoUrls:['photo'],sire:{sourceId:'sire',name:'부 원본',imageUrl:'sire-photo'}};
 const ctx=vm.createContext({document,window:{EntryNotePolicy:require('../public/entry-note-policy')},structuredClone,busy:false,uploading:false,dirty:false,state:{},$:id=>document.getElementById(id),esc:v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),errorAt:(id,text)=>document.getElementById(id).textContent=text,toast(){},currentEvent:()=>({entriesOpen:true}),entries:()=>stored,parents:()=>[],blankEntry:()=>({id:'new',photoIds:[],version:0}),uuid:()=> 'generated-'+(++next),File:class{constructor(parts,name,opts){this.type=opts.type}},compress:async()=>({id:'photo-'+(++next),blob:'synthetic'}),editEntry:entry=>opened=entry,detailEntry(){},Store:{live:true,pendingImport:async()=>pending&&structuredClone(pending),metadata:async()=>{metadata++;return structuredClone(info)},read:async()=>({entries:stored}),image:async()=>{images++;return{type:'image/png'}}},send:async command=>{calls.push(structuredClone(command));if(fail)throw Error('통신 오류');stored=[{...structuredClone(command.entry),status:'draft'}];return command.entry.id}});
 if(rtb){
  ctx.state.entryRules={morphStandard:'rtb-v1'};
  ctx.Store.read=async()=>({entries:stored,entryRules:{morphStandard:'rtb-v1'}});
 }
 vm.runInContext(importer,ctx);
 return{ctx,document,window,info,calls,pending,run:()=>ctx.importFeedle({preventDefault(){}}),images:()=>images,metadata:()=>metadata,opened:()=>opened,fail:value=>fail=value,change:value=>{const input=document.getElementById('import-note');input.value=value;input.dispatchEvent(new window.Event('input'));}};
}

test('Feedle imports one animal image and still imports the sire image',async()=>{
 const f=setup();f.info.photoUrls=['one','two','three'];await f.run();
 assert.equal(f.calls[0].entry.photoIds.length,1);
 assert.equal(f.images(),2);
});
test('a long imported parent name is editable before any uploads, without silently dropping characters',async()=>{
 const f=setup({rtb:true});f.info.sire.name='가나다라마바사아자차카타';
 await f.run();const input=f.document.getElementById('import-sire');
 assert.equal(input.value,f.info.sire.name);assert.equal(f.calls.length,0);assert.equal(f.images(),0);
 input.value='가나다라마바사아자차';await f.run();
 assert.equal(f.calls[0].parents.sire.name,input.value);assert.ok(f.calls[0].parents.sire.photoId);
});

test('oversized imported text is editable before saving; corrected import keeps all photo and parent information',async()=>{
 const original='긴 설명 '.repeat(15)+'<script>끝</script>',f=setup({note:original});
 await f.run();assert.equal(f.calls.length,0);assert.equal(f.images(),0);assert.equal(f.document.getElementById('import-note').value,original);assert.equal(f.document.querySelector('script'),null);assert.equal(f.document.getElementById('import-note').hasAttribute('maxlength'),false);
 await f.run();assert.equal(f.calls.length,0);assert.equal(f.images(),0);
 f.change('부모 확인\n먹이 반응 좋음');await f.run();
 assert.equal(f.calls.length,1);const saved=f.calls[0];assert.equal(saved.entry.note,'부모 확인\n먹이 반응 좋음');assert.equal(saved.entry.morph,'릴리');assert.equal(saved.entry.photoIds.length,1);assert.equal(saved.media.length,2);assert.equal(saved.parents.sire.name,'부 원본');assert.ok(saved.parents.sire.photoId);assert.equal(f.images(),2);assert.equal(f.opened().id,saved.entry.id);assert.equal(f.info.note,original);
});

test('retrying a legacy pending import preserves prepared media and parent IDs while correcting its note',async()=>{
 const pending={type:'import',entry:{id:'stable-entry',sourceId:'source',note:'🦎'.repeat(41),photoIds:['stable-photo']},parents:{sire:{id:'stable-sire',photoId:'stable-sire-photo'}},media:[{id:'stable-photo',blob:'existing'}]},before=structuredClone(pending),f=setup({pending});
 await f.run();assert.equal(f.calls.length,0);assert.equal(f.metadata(),0);assert.equal(f.document.getElementById('import-note').value,pending.entry.note);
 f.change('확인 완료');f.fail(true);await f.run();assert.equal(f.document.getElementById('import-note').value,'확인 완료');assert.equal(f.document.getElementById('import-submit').disabled,false);
 f.fail(false);await f.run();assert.equal(f.calls.length,2);assert.equal(f.calls[1].entry.note,'확인 완료');assert.deepEqual(f.calls[1].entry.photoIds,['stable-photo']);assert.deepEqual(f.calls[1].parents,pending.parents);assert.deepEqual(f.calls[1].media,pending.media);assert.deepEqual(pending,before);assert.equal(f.images(),0);
});

test('short notes import directly and changing the source link clears the previous note correction',async()=>{
 const short=setup({note:'정상 비고'});await short.run();assert.equal(short.calls.length,1);assert.equal(short.document.getElementById('import-note-review'),null);
 const f=setup({note:'가'.repeat(41)});await f.run();f.change('이전 개체 수정');f.document.getElementById('feedle-url').value='https://www.feedle.me/pet/different';f.info.sourceId='different';f.info.note='다른 원문';await f.run();
 assert.equal(f.calls[0].entry.note,'다른 원문');assert.equal(f.document.getElementById('import-note-review'),null);
});

test('changing the URL clears invalid native form state before the next submit; closing the same source preserves its text',async()=>{
 const original='원문 '.repeat(30),f=setup({note:original});await f.run();f.change('수정 중인 '+original);
 f.document.getElementById('import-dialog').close();f.ctx.openImport();assert.equal(f.document.getElementById('import-note').value,'수정 중인 '+original);
 f.document.getElementById('feedle-url').value='https://www.feedle.me/pet/new';f.ctx.resetImportedNote();assert.equal(f.document.getElementById('import-note-review'),null);assert.equal(f.document.getElementById('import-submit').textContent,'가져오기');assert.equal(f.calls.length,0);
});

test('an imported fourth line requires editing and a deliberately empty note is accepted',async()=>{
 const f=setup({note:'하나\n둘\n셋\n넷'});await f.run();assert.equal(f.calls.length,0);assert.match(f.document.getElementById('import-note-count').textContent,/4\/3줄/);
 f.change('');await f.run();assert.equal(f.calls.length,1);assert.equal(f.calls[0].entry.note,'');
});

test('RTB Feedle review keeps every character until the author fits the note into three ten-character lines',async()=>{
 const original='가'.repeat(30)+'🦎',f=setup({rtb:true,note:original});
 await f.run();
 const get=id=>f.document.getElementById(id);
 assert.equal(f.calls.length,0);assert.equal(f.images(),0);
 assert.equal(get('import-note').value.replace(/\n/g,''),original);
 assert.equal(get('import-note').hasAttribute('maxlength'),false);
 assert.match(get('import-note-review').textContent,/한 줄 10자, 최대 3줄/);
 assert.equal(get('import-note-count').textContent,'31/30자 · 4/3줄');
 assert.equal(get('import-note').getAttribute('aria-invalid'),'true');
 f.change('짧게\n'+'나'.repeat(21));await f.run();
 assert.equal(f.calls.length,0);assert.equal(get('import-note-count').textContent,'23/30자 · 4/3줄');
 f.change('🦎'.repeat(30));assert.equal(get('import-note-count').textContent,'30/30자 · 3/3줄');
 assert.equal(get('import-note-hint').hidden,true);await f.run();
 assert.equal(f.calls[0].entry.note,Array(3).fill('🦎'.repeat(10)).join('\n'));
 assert.equal(f.calls[0].media.length,2);assert.equal(f.info.note,original);
});

test('RTB panel imports keep the event type when loading a new link or resuming an import',async()=>{
 for(const pending of [null,{type:'import',entry:{id:'retry',note:'예시',auctionKind:'regular'},media:[]}]){
  const f=setup({rtb:true,pending});
  f.ctx.state.entryRules.panelOnly=true;
  const read=f.ctx.Store.read;
  f.ctx.Store.read=async()=>{const data=await read();data.entryRules.panelOnly=true;return data};
  await f.run();
  assert.equal(f.calls[0].entry.auctionKind,'event');
 }
});
test('RTB Feedle limits cover retries and direct imports without changing other channels',async()=>{
 const pending={type:'import',entry:{id:'retry',note:'가'.repeat(31)},media:[{id:'kept'}]};
 const retry=setup({rtb:true,pending});await retry.run();
 assert.equal(retry.calls.length,0);assert.equal(retry.metadata(),0);
 retry.change('한 줄\n다음 줄');await retry.run();
 assert.equal(retry.calls[0].entry.note,'한 줄\n다음 줄');assert.deepEqual(retry.calls[0].media,pending.media);
 const rtb=setup({rtb:true,note:'가'.repeat(30)});await rtb.run();
 assert.equal(rtb.document.getElementById('import-note-review'),null);
 assert.equal(rtb.calls[0].entry.note,Array(3).fill('가'.repeat(10)).join('\n'));
 const ordinary=setup({note:'가'.repeat(40)});await ordinary.run();
 assert.equal(ordinary.calls[0].entry.note,'가'.repeat(40));
});
