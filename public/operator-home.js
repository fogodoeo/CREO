document.addEventListener('DOMContentLoaded',()=>{
 'use strict';const $=id=>document.getElementById(id),Model=CreoOperatorHome,esc=CreoPlatform.escapeHtml;
 let catalog={channels:[]},rounds=[],activeId='',state=null,sequence=0,lastUrl='';
 const emit=(name,detail)=>{if(typeof CustomEvent!=='undefined')document.dispatchEvent(new CustomEvent(name,{detail}));};
 function login(message=''){emit('creo:operator-reset');$('dashboard').hidden=true;$('login-gate').hidden=false;$('login-error').textContent=message;$('login-submit').disabled=false;$('admin-password').focus()}
 function link(id,href){$(id).hidden=!href;if(href)$(id).href=href;else $(id).removeAttribute('href')}
 function agendaTitle(r){if(!r.date)return r.name||'';const [y,m,d]=r.date.split('-');for(const p of [`${y}.${m}.${d}`,`${y}-${m}-${d}`,`${m}/${d}`,`${Number(m)}/${Number(d)}`])if((r.name||'').startsWith(p)){const rest=r.name.slice(p.length).replace(/^[\s·-]+/,'');if(rest)return rest;}return r.name||'';}
 function renderAgenda(){
  const filter=$('schedule-filter').value||'upcoming';
  const list=Model.agenda([...rounds,...(catalog.plans||[])],filter);
  const year=new Date(Date.now()+32400000).getUTCFullYear();
  $('schedule-list').innerHTML=list.length?list.map(r=>{
   const date=r.date?String(r.date).slice(r.date.startsWith(String(year))?5:2).replaceAll('-','/'):'날짜 미정';
   const when='<time datetime="'+esc(r.date||'')+'">'+esc(date)+'</time>';
   const name='<strong>'+esc(agendaTitle(r))+'</strong>';
   if(r.planned)return '<div class="schedule-item schedule-planned">'+when+'<span>'+name+'<small>'+esc(r.detail)+' · 회차 개설 전</small></span><span></span></div>';
   const status=r.phase==='live'?'경매 진행 중':r.phase==='finished'||r.archiveId?'방송 종료 · 입금·배송·정산':r.status==='draft'?'개설 준비 중':'방송 준비';
   const active=Model.key(r)===Model.key(state.round)?' aria-current="true"':'';
   return '<a href="'+esc(Model.home(r.channelId,r.archiveId))+'" class="schedule-item"'+active+'>'+when+
    '<span>'+name+'<small>'+status+'</small></span><span aria-hidden="true">›</span></a>';
  }).join(''):'<p class="agenda-empty">표시할 방송이 없습니다. 다른 기간을 선택해 주세요.</p>';
 }
 function render(search=location.search,push=false){
  $('work-panel').hidden=true;const selectionQuery=new URLSearchParams(search);
  if(!selectionQuery.size&&typeof CreoOperatorDesk!=='undefined'){
   const start=CreoOperatorDesk.recommend(rounds,activeId);if(start)selectionQuery.set('channel',start.channelId);
  }
  state=Model.selection(catalog,rounds,activeId,selectionQuery);const {channel,round,archiveId}=state,links=Model.links(state),isNational=Model.national(channel);
  $('quick-channel').innerHTML=Model.families(catalog,channel.id).map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
  $('quick-channel').value=Model.family(channel);$('round-field').hidden=rounds.filter(r=>r.familyId===Model.family(channel)).length<2;
  $('quick-round').innerHTML=rounds.filter(r=>r.familyId===Model.family(channel)).map(r=>`<option value="${esc(Model.key(r))}">${esc(r.name)} · ${r.phase==='finished'||r.archiveId?'방송 종료':r.phase==='live'?'경매 진행 중':r.status==='draft'?'준비 중':'방송 준비'}</option>`).join('');if(round)$('quick-round').value=Model.key(round);
  for(const [id,name] of Object.entries({'quick-workspace':'workspace','quick-broadcast':'broadcast','quick-shipping':'shipping','quick-print':'print','quick-shipping-status':'shippingStatus','quick-parge':'parge','quick-pinball':'pinball','quick-captures':'captures','quick-survey':'survey','quick-settings':'settings','quick-rounds':'archives','quick-intake':'intake','quick-bookings':'bookings','manage-rounds':'rounds'}))link(id,links[name]);
  link('quick-report',links.report);
  link('quick-organizer',links.organizer);
  link('quick-dodosi',links.dodosi);
  if(links.workspace)link('quick-workspace',links.workspace+'&tab=items');
  for(const id of ['quick-workspace','quick-broadcast'])if(state.finished)$(id).hidden=true;
  const priority=state.finished?['quick-shipping','quick-dodosi','quick-organizer','quick-workspace','quick-broadcast']:['quick-workspace','quick-broadcast','quick-shipping','quick-dodosi','quick-organizer'];
  let step=0;for(const id of priority){document.querySelector('.pipeline').append($(id));if(!$(id).hidden)$(id).querySelector('.step').textContent=String(++step).padStart(2,'0');}
  document.querySelector('.pipeline').style.setProperty('--operation-count',Math.max(1,document.querySelectorAll('.pipeline a:not([hidden])').length));
  $('round-tools').hidden=![...$('round-tools').querySelectorAll('a')].some(a=>!a.hidden);
  $('manage-rounds').textContent=isNational?'회차 준비·방송 전환':'결과 보관·순위';$('national-intake').hidden=!isNational;
  $('work-title').textContent=state.label;$('work-badge').textContent=state.finished?'방송 종료':round.phase==='live'?'경매 진행 중':'방송 준비';$('work-badge').dataset.active=String(round.phase==='live');
  $('scope-note').textContent=state.finished?'남은 입금·배송·정산을 확인하세요.':channel.status==='draft'?'출품 검토 후 방송을 준비하세요.':'이 방송에서 할 일을 선택하세요.';
  const onairRound=rounds.find(r=>r.channelId===activeId&&!r.archiveId);
  $('onair-name').textContent=(onairRound?.name||catalog.channels.find(c=>c.id===activeId)?.name||'방송 회차 없음')+(onairRound?.phase==='finished'?' (종료됨)':'');
  document.querySelector('.onair')?.toggleAttribute('data-finished',onairRound?.phase==='finished');
  $('selection-panel').hidden=false;$('work-panel').hidden=false;$('load-error').hidden=true;$('platform-status').textContent='';document.title=state.label+' · 운영 홈';
  renderAgenda();
  const params=new URLSearchParams(search),shellParams=new URLSearchParams(state.home.split('?')[1]);for(const k of ['view','vendor','company','winner','action','status','desktop','report','item','desk','panel'])if(params.get(k))shellParams.set(k,params.get(k));
  if(typeof CreoOperatorDesk!=='undefined'&&window.matchMedia('(max-width:760px)').matches&&channel.dataAdapter==='platform'&&
   params.get('view')==='shipping'&&params.get('desktop')!=='1'&&!['vendor','company','winner','item'].some(k=>params.get(k))&&links.shipping){
   shellParams.delete('view');shellParams.set('desk','buyers');
  }
  history[push?'pushState':'replaceState'](null,'','/main?'+shellParams);
  lastUrl='/main?'+shellParams;
  document.querySelector('.topbar .brand').href=state.home+(params.get('desktop')==='1'?'&desktop=1':'');
  emit('creo:operator-ready',{state,catalog,rounds});
 }
 function failure(e){emit('creo:operator-reset');$('work-panel').hidden=true;$('load-error').hidden=false;$('load-error-text').textContent=e.message||'자료를 불러오지 못했습니다. 새로고침해 주세요.';$('platform-status').textContent='';}
 async function load(){const seq=++sequence;$('work-panel').hidden=true;$('selection-panel').hidden=true;$('load-error').hidden=true;$('platform-status').textContent='운영 정보를 불러오는 중…';$('refresh-home').disabled=true;
  try{const data=await CreoPlatform.api('operation-rounds');if(seq!==sequence)return;
   catalog=data;rounds=data.rounds;activeId=data.activeChannelId;
   render();
  }catch(e){if(seq!==sequence)return;if(e.status===401)return login('다시 로그인해 주세요.');failure(e)}finally{if(seq===sequence)$('refresh-home').disabled=false}}
 async function dashboard(){$('login-gate').hidden=true;$('dashboard').hidden=false;await load()}
 function changeScope(search){if(typeof CustomEvent!=='undefined'&&!document.dispatchEvent(new CustomEvent('creo:operator-before-navigate',{cancelable:true}))){render();return;}const q=new URLSearchParams(search),current=new URLSearchParams(location.search),view=current.get('view');if(view)q.set('view',view);if(current.get('desktop')==='1')q.set('desktop','1');try{render('?'+q,true)}catch(e){failure(e)}}
 $('quick-channel').addEventListener('change',()=>{const id=$('quick-channel').value,choices=rounds.filter(r=>r.familyId===id),chosen=(typeof CreoOperatorDesk!=='undefined'&&CreoOperatorDesk.recommend(choices,activeId))||choices.find(r=>r.channelId===activeId&&!r.archiveId)||choices.find(r=>!r.archiveId)||choices[0];changeScope(new URLSearchParams({channel:chosen?.channelId||id,...(chosen?.archiveId?{archive:chosen.archiveId}:{})}));});
 $('quick-round').addEventListener('change',()=>{const r=rounds.find(r=>Model.key(r)===$('quick-round').value);if(r)changeScope(new URLSearchParams({channel:r.channelId,...(r.archiveId?{archive:r.archiveId}:{})}));});
 document.addEventListener('creo:operator-navigate',e=>{try{render(e.detail.search,e.detail.push)}catch(error){failure(error)}});
 $('refresh-home').addEventListener('click',load);window.addEventListener('popstate',()=>{if(typeof CustomEvent!=='undefined'&&!document.dispatchEvent(new CustomEvent('creo:operator-before-navigate',{cancelable:true}))){if(lastUrl)history.pushState(null,'',lastUrl);return;}try{render()}catch(e){failure(e)}});
 $('schedule-filter').addEventListener('change',renderAgenda);
 document.addEventListener('creo:operator-auth-expired',()=>{
  ++sequence;state=null;rounds=[];catalog={channels:[]};
  login('다시 로그인해 주세요.');
 });
 $('login-form').addEventListener('submit',async e=>{e.preventDefault();$('login-submit').disabled=true;try{if(!await CreoPlatform.verifyAdmin($('admin-password').value))throw Error('비밀번호를 확인해 주세요.');$('admin-password').value='';await dashboard()}catch(e){login(e.message)}});
 async function logout(){++sequence;emit('creo:operator-reset');$('dashboard').hidden=true;try{await CreoPlatform.logout();location.replace('/main'+location.search)}catch(e){login('로그아웃하지 못했습니다. 다시 시도해 주세요.');$('logout-retry').hidden=false}}
 $('logout-button').addEventListener('click',logout);$('logout-retry').addEventListener('click',logout);
 window.addEventListener('pagehide',()=>{$('dashboard').hidden=true});window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 (async()=>{try{if(await CreoPlatform.verifyAdmin())return dashboard();login()}catch(e){login('연결을 확인한 뒤 다시 로그인해 주세요.')}})();
});
