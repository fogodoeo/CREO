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
  return {document,open,calls};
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
