document.addEventListener('DOMContentLoaded',()=>{
 'use strict';let state=null,scopeKey='',lastCounts=null,version=0,timer,lastLoaded=0,lastCatalog=null,inFlight=null,scheduledForce=false,scheduledAfterWrite=false;
 const FRESH_MS=15000;
 const $=id=>document.getElementById(id),keys=['shipping','organizer','changes'];
 const keyOf=s=>s?s.channel.id+'@'+(s.archiveId||''):'';
 let lastDesk=null;
 const overview=()=>Boolean($('round-desk') && !$('work-panel')?.hidden && state?.channel.dataAdapter==='platform');
 function publish(desk,failed=false){
  if(overview()&&typeof window.CustomEvent==='function')document.dispatchEvent(new window.CustomEvent('creo:operator-summary',{detail:{key:scopeKey,desk,failed}}));
 }
 const hosts=key=>[...document.querySelectorAll('[data-work-key="'+key+'"]'),...(['shipping','organizer'].includes(key)?[$('quick-'+key)]:[])].filter(Boolean);
 function reset(){for(const badge of document.querySelectorAll('.operator-work-count'))badge.remove();for(const node of document.querySelectorAll('[data-work-pending]'))node.removeAttribute('data-work-pending');for(const opt of document.querySelectorAll('#operator-task-select option[data-base-label]'))opt.textContent=opt.dataset.baseLabel;}
 function badge(host,count,label){
  if(!host||!count)return;
  const b=document.createElement('span');
  b.className='operator-work-count';
  b.textContent=host.classList.contains('operation')?'확인 필요 '+count+'건':count;
  b.title=label+' '+count+'건';
  b.setAttribute('aria-label',b.title);
  host.append(b);
  host.dataset.workPending='true';
 }
 function paint(counts){
  reset();
  if(!counts)return;
  const labels={shipping:'결제 신고·변경 확인',organizer:'정산 신고·입금 확인',changes:'변경 요청 확인'};
  for(const key of keys){
   for(const node of hosts(key))badge(node,counts[key],labels[key]);
   const opt=document.querySelector('#operator-task-select option[value="'+key+'"]');
   if(opt&&counts[key]>0){
    opt.dataset.baseLabel||=opt.textContent;
    opt.textContent=opt.dataset.baseLabel+(key==='shipping'?' (확인 ':' (')+counts[key]+'건)';
   }
  }
  badge(document.querySelector('[data-work-group="finance"]'),keys.reduce((n,k)=>n+(counts[k]||0),0),'확인 필요');
 }
 async function refresh({force=false,afterWrite=false}={}){
  if(!state)return;const selected=state,selectedKey=keyOf(selected);
  // A tab change recreates its state object, not its underlying round. Share a
  // pending read, but follow a save with a new read if the first began earlier.
  const full=overview();
  if(inFlight?.key===selectedKey){if(afterWrite||(full&&!inFlight.full))inFlight.afterWrite=true;return;}
  if(!force&&lastCounts&&Date.now()-lastLoaded<FRESH_MS&&(!full||lastDesk)){if(full)publish(lastDesk);return;}
  const seq=++version,request={key:selectedKey,afterWrite:false,full};inFlight=request;
  // Background refresh keeps the current badges and never inserts a loading row.
  const message=$('work-summary-status');message.hidden=true;message.textContent='';
  try{
   const search=selected.archiveId?'?archive='+encodeURIComponent(selected.archiveId):'';
   const data=await CreoPlatform.api('channels/'+encodeURIComponent(selected.channel.id)+'/work-summary'+search+(full?(search?'&':'?')+'overview=1':''));
   if(seq!==version||keyOf(state)!==selectedKey)return;
   if(data.channelId!==selected.channel.id||(data.archiveId||'')!==(selected.archiveId||''))throw Error('회차를 다시 확인해 주세요.');
   if(full&&!data.desk)throw Error('운영 홈을 새로고침해 주세요.');
   lastCounts=data.counts;lastLoaded=Date.now();paint(lastCounts);
   lastDesk=full?data.desk:null;if(full)publish(lastDesk);
   message.hidden=true;message.textContent='';
  }catch(error){if(seq!==version||keyOf(state)!==selectedKey)return;
   if(error.status===401){document.dispatchEvent(new CustomEvent('creo:operator-auth-expired'));return;}
   lastCounts=null;lastDesk=null;lastLoaded=0;reset();publish(null,true);message.hidden=false;message.innerHTML='회차 정보를 불러오지 못했어요. <button type="button">다시 확인</button>';message.querySelector('button').onclick=()=>refresh({force:true});}
  finally{if(inFlight===request){inFlight=null;if(request.afterWrite&&keyOf(state)===selectedKey)refresh({force:true});}}
 }
 function schedule({force=false,afterWrite=false}={}){scheduledForce||=force;scheduledAfterWrite||=afterWrite;clearTimeout(timer);timer=setTimeout(()=>{const options={force:scheduledForce,afterWrite:scheduledAfterWrite};scheduledForce=false;scheduledAfterWrite=false;refresh(options);},300);}
 document.addEventListener('creo:operator-ready',event=>{const next=event.detail.state,nextKey=keyOf(next),catalog=event.detail.catalog,catalogChanged=Boolean(catalog&&catalog!==lastCatalog);if(catalog)lastCatalog=catalog;if(nextKey!==scopeKey){scopeKey=nextKey;lastDesk=null;lastCounts=null;lastLoaded=0;version++;inFlight=null;clearTimeout(timer);scheduledForce=false;scheduledAfterWrite=false;}state=next;paint(lastCounts);refresh({force:catalogChanged});});
 document.addEventListener('creo:operator-reset',()=>{state=null;scopeKey='';lastCounts=null;lastDesk=null;lastLoaded=0;lastCatalog=null;inFlight=null;version++;clearTimeout(timer);scheduledForce=false;scheduledAfterWrite=false;reset();$('work-summary-status').hidden=true;});
 window.addEventListener('focus',()=>schedule({force:true}));
 document.addEventListener('creo:desk-refresh',()=>{if(overview())schedule({force:true});});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule({force:true});});
 $('operator-frame').addEventListener('load',()=>schedule());
 $('operator-reload').addEventListener('click',()=>schedule({force:true}));
 window.addEventListener('message',event=>{
  if(event.origin!==location.origin||event.source!==$('operator-frame').contentWindow)return;
  if(event.data?.type==='creo:operator-auth-expired'&&state){document.dispatchEvent(new CustomEvent('creo:operator-auth-expired'));return;}
  if(event.data?.type==='creo:operator-data-changed'&&state&&event.data.channelId===state.channel.id)schedule({force:true,afterWrite:true});
  else if(event.data?.type==='creo:operator-dirty'&&event.data.dirty===false&&event.data.busy!==true)schedule({force:true,afterWrite:true});
 });
});
