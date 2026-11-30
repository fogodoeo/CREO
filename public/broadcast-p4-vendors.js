(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CreoP4Vendors=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const text=(value,max)=>String(value??'').trim().slice(0,max);
 const key=value=>String(value??'').trim().normalize('NFKC').replace(/\s+/g,'').toLowerCase();
 function safeLogo(value){const raw=text(value,2048);if(!raw)return '';try{return ['http:','https:'].includes(new URL(raw,'https://creo.invalid').protocol)?raw:'';}catch{return '';}}
 // Display-only projection. Never forward contacts, settlement or directory metadata.
 function catalog(vendors){return (Array.isArray(vendors)?vendors:[]).filter(v=>v&&v.active!==false&&!v.deletedAt&&v.nationalParticipation?.enabled!==false&&text(v.name,160)).map(v=>({id:text(v.id,100),name:text(v.name,160),logoUrl:safeLogo(v.logoUrl)}));}
 function names(value){return [...new Set(String(value||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean))];}
 function select(value,vendors,{automatic=true}={}){const list=catalog(vendors),manual=names(value);if(!manual.length)return automatic?list:[];return manual.map(name=>{const matches=list.filter(v=>key(v.name)===key(name));return matches.length===1?{...matches[0],name}:{id:'',name,logoUrl:''};});}
 function columns(count){return count<=6?Math.max(1,count):Math.ceil(count/2);}
 return Object.freeze({catalog,names,select,columns,safeLogo});
});
