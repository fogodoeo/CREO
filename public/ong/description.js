'use strict';
// Preserve a structured legacy morph when editing unrelated fields. Only new copy
// goes to the single note line on air. Never cut or discard an oversized import.
(function(root,factory){
 const api=factory(typeof module==='object'&&module.exports?require('../entry-note-policy'):root.EntryNotePolicy);
 if(typeof module==='object'&&module.exports)module.exports=api;else root.OngDescription=api;
})(typeof globalThis==='undefined'?this:globalThis,function(Note){
 const omitted=()=>({version:1,combos:[],traits:{아잔틱:'',초초:''},omitted:true});
 const text=x=>String(x??'').replace(/\r\n?/g,'\n');
 function editor(entry,rtb){
   const prior=text(entry.morph).trim(),memo=text(entry.note),limits=rtb?Note.RTB_LIMITS:{};
   const already=!!prior&&(memo.trim()===prior||memo.trim().startsWith(prior+'\n'));
   const joint=already?memo:[prior,memo].filter(Boolean).join('\n');
   const joined=Note.inspect(joint,limits);
   const separate=!!prior&&!joined.valid&&!already;
   const raw=separate?memo:joint;
   const initial=Note.inspect(raw,limits).text;
   function values(next,keep=true){
     const shown=text(next);
     const old=keep&&prior&&!already&&(separate||shown===initial)&&(!rtb||entry.morphSelection&&!entry.morphSelection.omitted);
     if(old)return {morph:prior,morphSelection:entry.morphSelection,note:shown===initial?memo:shown};
     // A long free-text import cannot be silently folded into the 3-line field.
     if(separate&&keep&&rtb)return {error:'기존 모프를 비고에 옮겨 적고, 기존 모프를 지워 주세요.'};
     return {morph:'',morphSelection:rtb?omitted():undefined,note:shown};
   }
   return {initial,raw,extra:separate?prior:'',values};
 }
 return {editor,omitted};
});
