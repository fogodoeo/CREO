'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {parseHTML}=require('linkedom');
const source=fs.readFileSync(require.resolve('../public/entry-parent-picker.js'),'utf8');
function setup(){
  const {document,window}=parseHTML('<html><body><button id="trigger"></button></body></html>');
  window.HTMLElement.prototype.showModal=function(){this.setAttribute('open','');};
  window.HTMLElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new window.Event('close'));};
  const ctx=vm.createContext({window:{},URL,Blob,location:{origin:'https://example.test'}});
  vm.runInContext(source,ctx);
  const trigger=document.querySelector('#trigger'),calls=[];
  const open=(parents,role='sire')=>ctx.window.CreoParentPicker.open({role,trigger,parents,
    media:['a','b'].map(id=>({id,url:'/images/'+id})),
    onUpload:()=>calls.push('upload'),onPick:p=>calls.push(p.id)});
  return {document,window,open,calls,bind:ctx.window.CreoParentPicker.bindName};
}
test('parent picker ranks mixed timestamps, deduplicates matching records and searches only the requested role',()=>{
  const {open,document,calls}=setup();
  const saved={name:'크림',sex:'male',photoId:'a',photoId2:'b',morph:'릴리',code:'H-2'};
  const parents=[{...saved,id:'old',updatedAt:1000},{id:'dam',sex:'female',name:'크림 모'},
    ...Array.from({length:5},(_,i)=>({id:'old'+i,name:'다른 부'+i,sex:'male',updatedAt:'2026-01-04T03:20:00Z'})),
    {...saved,id:'recent',updatedAt:Date.parse('2026-01-05T00:00:00Z')}];
  assert.equal(open(parents),true);
  const rows=[...document.querySelectorAll('.parent-picker-row')];
  assert.equal(rows.length,6);
  assert.equal(rows[0].querySelector('strong').textContent,'크림');
  assert.equal(rows[0].querySelectorAll('img').length,2);
  const search=document.querySelector('[type=search]');
  assert.equal(search.hidden,false);search.value='h-2';search.oninput();
  assert.equal(rows.filter(row=>!row.hidden).length,1);
  rows[0].click();assert.deepEqual(calls,['recent']);
  assert.equal(document.querySelectorAll('dialog').length,0);
});
test('parent picker falls back when empty, allows a new upload and does nothing on cancel',()=>{
  const {open,document,calls}=setup();
  const parents=[{name:'모',sex:'female',id:'mom'}];
  assert.equal(open(parents),false);
  assert.equal(open(parents,'dam'),true);
  assert.equal(document.querySelector('[type=search]').hidden,true);
  document.querySelector('header button').click();assert.deepEqual(calls,[]);
  open(parents,'dam');document.querySelector('footer button').click();
  assert.deepEqual(calls,['upload']);
});

function combo(role='sire',extra=[]){
 const {document,window,bind,calls}=setup(),label=document.createElement('label'),input=document.createElement('input');
 label.append(input);document.body.append(label);
 const dad={sex:'male',vendorId:'mine',name:'크림',photoId:'a',photoId2:'b',morph:'릴리화이트',updatedAt:10};
 const data={ownerId:'mine',parents:[
  {...dad,id:'duplicate',updatedAt:1},{...dad,id:'recent',updatedAt:30},
  {...dad,id:'same',photoId:'b',photoId2:'',morph:'레드',code:'D-912'},
  {...dad,id:'mom',sex:'female',name:'솜이',updatedAt:60},
  {...dad,id:'other',vendorId:'other',name:'비공개'},
  {...dad,id:'unnamed',name:''},...extra
 ],media:[{id:'a',url:'/a'},{id:'b',url:'/b'}]};
 bind({input,role,source:()=>data,isCurrent:()=>true,onPick:p=>calls.push(p.id)});
 const fire=(type,fields={})=>input.dispatchEvent(Object.assign(new window.Event(type,{cancelable:true}),fields));
 const key=(key,init)=>fire('keydown',{key,...init});
 const write=name=>{input.value=name;fire('input')};
 const rows=()=>Array.from(document.querySelectorAll('[role=option]'));
 return {data,input,document,calls,fire,key,rows,write};
}
test('type a name or Korean initials, choose by photo, never attach a parent on blur or IME confirmation',()=>{
 const {document,input,fire,key,write,rows,calls}=combo();
 fire('focus');
 assert.equal(input.getAttribute('aria-expanded'),'true');
 assert.equal(rows().length,2);assert.equal(rows()[0].querySelectorAll('img').length,2);
 assert.equal(document.querySelector('label [role=listbox]'),null);
 assert.doesNotMatch(document.body.textContent,/비공개|솜이/);
 write('ㅅ');assert.equal(rows().length,0);
 write('ㅋㄹ');assert.equal(rows().length,2);
 key('ArrowDown');assert.equal(input.getAttribute('aria-activedescendant'),rows()[0].id);
 key('Enter',{isComposing:true});assert.deepEqual(calls,[]);
 key('Escape');assert.equal(rows().length,0);assert.equal(input.value,'ㅋㄹ');
 write('크림');key('Enter');assert.deepEqual(calls,[]);
 write('새 이름');fire('blur');assert.equal(input.value,'새 이름');assert.deepEqual(calls,[]);
 write('D-9');assert.equal(rows().length,1);rows()[0].click();
 assert.deepEqual(calls,['same']);assert.equal(input.getAttribute('aria-expanded'),'false');
});
test('saved suggestions are scoped, stale choices fail closed, and keyboard access extends beyond the first page',()=>{
 const mom=combo('dam');mom.fire('focus');assert.equal(mom.rows().length,1);
 mom.key('ArrowDown');mom.key('Enter');assert.deepEqual(mom.calls,['mom']);
 const switched=combo();switched.fire('focus');switched.data.ownerId='changed';switched.rows()[0].click();
 assert.deepEqual(switched.calls,[]);
 const fresh=combo();fresh.fire('focus');fresh.data.parents=[];fresh.rows()[0].click();assert.deepEqual(fresh.calls,[]);
 const many=combo('sire',Array.from({length:24},(_,i)=>({name:'하루'+i,id:'id'+i,sex:'male',vendorId:'mine',updatedAt:100+i})));
 many.fire('focus');assert.equal(many.rows().length,14);
 for(let i=0;i<16;i++)many.key('ArrowDown');
 many.key('Enter');assert.deepEqual(many.calls,['id8']);
 const sibling=combo('sibling');sibling.fire('focus');assert.equal(sibling.input.hasAttribute('role'),false);
});
