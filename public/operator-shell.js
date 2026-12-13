document.addEventListener('DOMContentLoaded',()=>{
 'use strict';const $=id=>document.getElementById(id),Model=CreoOperatorShell,esc=CreoPlatform.escapeHtml;
 let state=null,rounds=[],current='home',source='',dirty=false,busy=false,contextOpen=false,contextScope='round';
 $('operator-frame').setAttribute('allowfullscreen','');
 const desktop=window.matchMedia('(min-width:1200px)'),mobile=window.matchMedia('(max-width:760px)');
 const syncMenu=()=>{$('operator-menu').open=desktop.matches;};syncMenu();desktop.addEventListener('change',syncMenu);
 function syncToolbar(){
  const actions=document.querySelector('.operator-actions'),more=document.querySelector('.operator-more'),heading=document.querySelector('.operator-heading');
  actions.insertBefore($('operator-outputs'),more);
  if(mobile.matches){heading.append($('operator-context-toggle'));more.querySelector('nav').prepend($('refresh-home'),$('operator-reload'));}
  else{actions.insertBefore($('operator-context-toggle'),more);actions.insertBefore($('refresh-home'),more);actions.insertBefore($('operator-reload'),more);}
  syncContext();
 }

 function syncContext(){
  const compact=Boolean(state)&&current!=='home'&&contextScope!=='global',toggle=$('operator-context-toggle'),panel=$('selection-panel');
  toggle.hidden=!compact;toggle.setAttribute('aria-expanded',String(compact&&contextOpen));
  toggle.textContent=contextOpen?'선택 닫기':contextScope==='program'?'프로그램 변경':mobile.matches?Model.compactRound(state):'방송일 변경';
  toggle.setAttribute('aria-label',contextOpen?'선택 닫기':contextScope==='program'?'프로그램 변경':(state?.label||'선택한 회차')+' 방송일 변경');
  panel.classList.toggle('compact-closed',compact&&!contextOpen);
  if(compact&&!contextOpen&&panel.contains(document.activeElement))toggle.focus();
 }
 mobile.addEventListener('change',syncToolbar);syncToolbar();
 $('operator-context-toggle').addEventListener('click',()=>{contextOpen=!contextOpen;syncContext();if(contextOpen)$('quick-channel').focus();});
 function allowed(){if(busy){$('operator-frame').contentWindow.postMessage({type:'creo:operator-navigation-blocked'},location.origin);return false;}return !dirty||window.confirm('저장하지 않은 입력이 있습니다. 이 화면을 떠날까요?');}
 function clear(){source='';dirty=false;busy=false;$('operator-frame').removeAttribute('src');$('operator-content').hidden=true;}
 function navigate(search,push=true){if(!allowed())return false;dirty=false;document.dispatchEvent(new CustomEvent('creo:operator-navigate',{detail:{search,push}}));return true;}
 function render(detail){state=detail.state;rounds=detail.rounds||[];const previous=current,q=new URLSearchParams(location.search);current=q.get('view')||'home';if(current==='bookings'&&q.get('action')==='region')current='regions';const e=Model.entry(state,current);if(current!==previous)contextOpen=false;contextScope=e?.scope||'round';
  const groups=Model.menu(state);
  const mobileTarget=mobile.matches?Model.mobileHref(state,current,location.search):'';
  const mobileEntry=$('operator-mobile-entry');if(mobileEntry){mobileEntry.hidden=!mobile.matches||current!=='home';mobileEntry.href=Model.entry(state,'vendors')?Model.home(state,'vendors'):'';if(!mobileEntry.href)mobileEntry.hidden=true;}
  if(mobileTarget){location.replace(mobileTarget);return;}
  const shortcuts=Model.quickLinks(state),outputs=Model.displays(state);
  const focusBuyer=current==='shipping'&&q.get('item')&&q.get('vendor');
  const focusP2=current==='broadcast'&&q.get('panel')==='p2';
  document.body.classList.toggle('operator-focused',!!(focusBuyer||focusP2));
  document.body.dataset.operatorView=current;
  $('admin-nav').innerHTML=`<a class="nav-home" href="${esc(Model.home(state))}"${current==='home'?' aria-current="page"':''}>운영 홈</a>`+shortcuts.map(n=>`<a data-work-key="${n.key}" href="${esc(n.href)}"${n.key===current?' aria-current="page"':''}>${esc(n.label)}</a>`).join('')+`<details class="operator-all-tools"><summary>전체 도구</summary>${groups.map(g=>`<a data-work-group="${g.id}" href="${esc(Model.home(state,g.entries[0].key))}"${g.id===e?.group?' data-current-group="true"':''}>${esc(g.label)}</a>`).join('')}</details>`;
  $('operator-outputs').hidden=!outputs.length;
  $('operator-output-links').innerHTML=outputs.map(n=>`<a href="${esc(n.href)}" target="_blank" rel="noopener">${esc(n.label)} 미리보기</a>`).join('');
  $('operator-outputs').open=false;
  const related=focusBuyer||focusP2?null:groups.find(g=>g.id===e?.group);
  $('operator-task-nav').hidden=!related;
  $('operator-task-nav').innerHTML=related?related.entries.map(n=>`<a data-work-key="${n.key}" href="${esc(Model.home(state,n.key))}"${n.key===current?' aria-current="page"':''}>${esc(n.label)}</a>`).join(''):'';
  $('operator-task-picker').hidden=!related;
  $('operator-task-select').innerHTML=related?related.entries.map(n=>`<option value="${esc(n.key)}" data-base-label="${esc(n.label)}"${n.key===current?' selected':''}>${esc(n.label)}</option>`).join(''):'';
  const program=CreoOperatorHome.families(detail.catalog,state.channel.id).find(p=>p.id===CreoOperatorHome.family(state.channel))?.name||'';
  $('selection-panel').hidden=e?.scope==='global';if(e?.scope==='program'){$('round-field').hidden=true;$('manage-rounds').hidden=true;}$('work-panel').hidden=current!=='home';$('operator-content').hidden=current==='home';$('operator-page-title').textContent=e?.label||'열 수 없는 메뉴';$('operator-breadcrumb').textContent=e?.scope==='global'?'전체 운영':e?.scope==='program'?(program||'전체 업체'):program&&!state.label.includes(program)?program+' · '+state.label:state.label;syncContext();
  if(focusBuyer||focusP2)$('operator-page-title').textContent=focusBuyer?'수령·결제 확인':'P2 제어';
  document.title=(e?.label||'운영 홈')+' · CREO';
  $('refresh-home').hidden=current!=='home';$('operator-reload').hidden=current==='home';$('operator-page-title').hidden=current==='home';document.body.classList.toggle('operator-working',current!=='home');document.querySelector('.operator-more').open=false;
  document.querySelector('.skip').href=current==='home'?'#work-title':'#operator-page-title';
  if(current==='home'){$('operator-standalone').hidden=true;clear();return;}
  // Installed carrier extensions are scoped to top-level dispatch pages.
  // Its native page supplies the same navigation without changing that contract.
  if(['parge','dodosi'].includes(current)&&e?.href){location.replace(e.href);return;}
  const next=Model.frame(state,current,location.search);$('operator-unavailable').hidden=Boolean(next);$('operator-frame').hidden=!next;$('operator-standalone').hidden=!next;
  if(!next){source='';$('operator-loading').hidden=true;$('operator-frame').removeAttribute('src');return;}
  const standalone=new URL(next,location.origin);standalone.searchParams.delete('embedded');standalone.searchParams.delete('adminShell');$('operator-standalone').href=standalone.pathname+standalone.search+standalone.hash;$('operator-frame').title=e.label;
  if(source!==next){source=next;dirty=false;busy=false;$('operator-loading').hidden=false;$('operator-frame').src=next;}
 }
 $('operator-task-select').addEventListener('change',()=>{const key=$('operator-task-select').value;if(!state||!Model.entry(state,key))return;if(navigate('?'+Model.home(state,key).split('?')[1]))$('operator-page-title').focus();else $('operator-task-select').value=current;});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!desktop.matches&&$('operator-menu').open){$('operator-menu').open=false;$('operator-menu').querySelector('summary').focus();}});
 document.addEventListener('pointerdown',e=>{if(!desktop.matches&&$('operator-menu').open&&!$('operator-menu').contains(e.target))$('operator-menu').open=false;});
 document.addEventListener('creo:operator-ready',e=>render(e.detail));
 document.addEventListener('creo:operator-reset',()=>{clear();document.body.classList.remove('operator-focused');});
 document.addEventListener('creo:operator-before-navigate',e=>{if(!allowed())e.preventDefault();else dirty=false;});
 $('operator-frame').addEventListener('load',()=>{try{const doc=$('operator-frame').contentDocument;if(doc&&!doc.documentElement.classList.contains('operator-embedded')){const bridge=doc.createElement('script');bridge.src='/operator-embed.js?v=20261213-desk';doc.head.appendChild(bridge);}}catch(_){}$('operator-loading').hidden=true;});
 $('operator-reload').addEventListener('click',()=>{if(!allowed())return;dirty=false;if(source){$('operator-loading').hidden=false;$('operator-frame').src=source;}});
 document.addEventListener('click',event=>{const a=event.target.closest?.('a');if(!a||!state||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||a.target==='_blank'||a.hasAttribute('download'))return;
  const url=new URL(a.href,location.href);if(url.origin!==location.origin)return;
  const resolved=Model.resolve(url.pathname+url.search,state);if(!resolved)return;event.preventDefault();
  if(follow(resolved)){if(!desktop.matches)$('operator-menu').open=false;$(current==='home'?'work-title':'operator-page-title').focus();}
 });
 window.addEventListener('message',event=>{if(event.origin!==location.origin||event.source!==$('operator-frame').contentWindow)return;const data=event.data;if(data?.type==='creo:operator-dirty'){dirty=data.dirty===true;if(typeof data.busy==='boolean')busy=data.busy;return;}if(data?.type!=='creo:operator-link'||!state)return;
  const resolved=Model.resolve(data.href,state);if(resolved)follow(resolved);
 });
 function follow(resolved){const q=new URLSearchParams(location.search),target=resolved.url.searchParams;
  q.set('view',resolved.key);for(const key of ['vendor','company','winner','action','status','report','item','desk','panel'])q.delete(key);
  if(target.get('desktop')==='1')q.set('desktop','1');
  // Only the common national reception URL inherits a selected round. Concrete
  // event links (including CLAB intake) and explicit returnChannel always win.
  const shellLink=['/main','/main/','/index.html'].includes(resolved.url.pathname);
  const reception=['bookings','regions','intake'].includes(resolved.key);
  const commonNational=reception&&!shellLink&&target.get('channel')==='national-cre'&&!target.get('returnChannel');
  const selectRound=round=>{q.set('channel',round.channelId);if(round.archiveId)q.set('archive',round.archiveId);else q.delete('archive');};
  if(commonNational){
   const date=target.get('broadcastDate');
   if(date){
    const matches=rounds.filter(r=>r.familyId==='national-cre'&&r.date===date&&!r.scopeError),currentMatch=matches.find(r=>r.channelId===state.channel.id&&(r.archiveId||'')===state.archiveId),unarchived=matches.filter(r=>!r.archiveId);
    const chosen=currentMatch||(unarchived.length===1?unarchived[0]:matches.length===1?matches[0]:null);
    if(!chosen){$('work-summary-status').textContent='요청한 방송일을 찾을 수 없습니다. 방송 일정을 새로고침해 주세요.';$('work-summary-status').hidden=false;return false;}
    selectRound(chosen);
   }else if(!CreoOperatorHome.national(state.channel)){
    const chosen=rounds.find(r=>r.channelId==='national-cre'&&!r.archiveId&&!r.scopeError)||rounds.find(r=>r.familyId==='national-cre'&&!r.archiveId&&!r.scopeError)||rounds.find(r=>r.familyId==='national-cre'&&!r.scopeError);
    if(chosen)selectRound(chosen);else return false;
   }
  }else if(target.get('returnChannel')||(target.has('channel')&&(shellLink||reception||!['vendors','access','rates'].includes(resolved.key)))){
   q.set('channel',target.get('returnChannel')||target.get('channel'));if(target.has('archive'))q.set('archive',target.get('archive'));else q.delete('archive');
  }else if(resolved.key==='vendors'&&target.get('program')&&target.get('program')!==CreoOperatorHome.family(state.channel)){
   const chosen=rounds.find(r=>r.familyId===target.get('program')&&!r.archiveId)||rounds.find(r=>r.familyId===target.get('program'));
   if(chosen){q.set('channel',chosen.channelId);if(chosen.archiveId)q.set('archive',chosen.archiveId);else q.delete('archive');}
  }
  if(target.get('vendor')&&['vendors','shipping','items','members','bookings','regions','intake','organizer'].includes(resolved.key))q.set('vendor',target.get('vendor'));
  if(resolved.key==='organizer'&&target.get('report'))q.set('report',target.get('report'));
  if(resolved.key==='broadcast'&&target.get('panel')==='p2')q.set('panel','p2');
  if(resolved.key==='home'&&target.get('desk'))q.set('desk',target.get('desk'));
  if(resolved.key==='shipping'&&target.get('item')&&target.get('vendor'))q.set('item',target.get('item'));
  if(['shipping','organizer'].includes(resolved.key))for(const key of ['company','winner'])if(target.get(key))q.set(key,target.get(key));
  if(resolved.key==='bookings'&&target.get('action')==='region')q.set('action','region');
  if(resolved.key==='print'&&target.get('action')==='labels')q.set('action','labels');
  if(resolved.key==='intake'&&target.get('status')==='approved')q.set('status','approved');
  return navigate('?'+q);
 }
 window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
});
