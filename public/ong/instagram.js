'use strict';
// Store a handle only. A pasted profile URL, its tracking query and fragments
// are never saved. This module makes no network requests.
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.OngInstagram=api;
})(typeof globalThis==='undefined'?this:globalThis,function(){
 const message='인스타그램 아이디나 프로필 링크를 확인해 주세요.';
 function invalid(){throw Object.assign(new Error(message),{status:422})}
 function normalize(input){
   if(typeof input!=='string'||input.length>2048)invalid();
   let value=input.trim();
   if(!value)return '';
   if(/[\s\\\0-\x1f\x7f]/.test(value))invalid();
   const profile=/^(?:https?:\/\/)?(?:(?:www|m)\.)?instagram\.com\/([^/?#]+)\/?(?:[?#].*)?$/i.exec(value);
   if(profile){
      value=profile[1];
      if(/^(?:p|reels?|stories|explore|accounts|direct|about|developer|share|tv|legal|oauth|challenge|directory|web|links|api|_u)$/i.test(value))invalid();
   }
   value=value.replace(/^@/,'');
   if(!/^[a-zA-Z0-9._]{1,30}$/.test(value)||value.startsWith('.')||value.endsWith('.')||value.includes('..'))invalid();
   return value.toLowerCase();
 }
 function field(value=''){
   const handle=normalize(value);
   return '<label class="field od-instagram" for="profile-instagram"><span>인스타그램 아이디 <small>선택</small></span>'+
    '<input id="profile-instagram" type="text" value="'+(handle?'@'+handle:'')+'" placeholder="@아이디 또는 프로필 링크" maxlength="2048" autocorrect="off" autocapitalize="none" autocomplete="off" enterkeyhint="done" spellcheck="false" aria-describedby="profile-instagram-error">'+
    '<span class="field-error" id="profile-instagram-error" role="alert" hidden></span></label>';
 }
 function read(input){
   if(!input)return {};
   try{
     const instagramId=normalize(input.value);
     input.removeAttribute('aria-invalid');
     return {instagramId};
   }catch(error){
     input.setAttribute('aria-invalid','true');
     const help=input.parentElement.querySelector('.field-error');
     if(help){help.textContent=message;help.hidden=false}
     input.focus();
     throw error;
   }
 }
 function bind(input){
   if(!input||input.dataset.ongBound)return;
   input.dataset.ongBound='yes';
   input.addEventListener('input',()=>{
     input.removeAttribute('aria-invalid');
     const help=input.parentElement.querySelector('.field-error');if(help)help.hidden=true;
   });
   input.addEventListener('change',()=>{
     try{const value=normalize(input.value);input.value=value?'@'+value:''}catch{}
   });
 }
 // Optional promotion material is independent of required contact and bank details.
 // Missing keys drive the prompt without sending an Instagram ID to the work list.
 function promotionMissing(profile){
   if(!profile||profile.role==='staff'||profile.canClaim)return [];
   const missing=[];
   if(!String(profile.logoUrl||'').trim())missing.push('logo');
   if(!String(profile.instagramId||'').trim())missing.push('instagram');
   return missing;
 }
 return {normalize,field,read,bind,message,promotionMissing};
});
