// Carrier helpers require a top-level page. Share navigation without moving
// their form, extension messages or reservation state into an iframe.
document.addEventListener('creo:native-operator-ready',async()=>{
 'use strict';if(window.parent!==window||document.getElementById('native-operator-shell'))return;
 try{
  const catalog=await CreoPlatform.api('operation-rounds'),Model=CreoOperatorShell,Home=CreoOperatorHome,esc=CreoPlatform.escapeHtml;
  if(document.getElementById('native-operator-shell'))return;
  const key=location.pathname==='/dodosi-dispatch.html'?'dodosi':'parge';
  const state=Home.selection(catalog,catalog.rounds,catalog.activeChannelId,location.search),entry=Model.entry(state,key);if(!entry)return;
  const content=document.querySelector('body>main');if(!content)return;
  const groups=Model.menu(state),related=groups.find(g=>g.id===entry.group),shell=document.createElement('div');
  const link=(item,current=false)=>`<a href="${esc(item.href)}"${current?' aria-current="page"':''}${item.external?' target="_blank" rel="noopener"':''}>${esc(item.label)}</a>`;
  const mobile=window.matchMedia('(max-width:760px)'),query=new URLSearchParams(location.search);
  const homeLink=e=>({...e,href:e.key===key?e.href:(mobile.matches?Model.mobileHref(state,e.key,location.search):'')||Model.home(state,e.key,query.get('desktop')==='1'?{desktop:'1'}:{})});
  shell.id='native-operator-shell';shell.className='native-operator-shell';
  shell.innerHTML=`<a class="native-skip" href="#native-work">작업 화면으로 건너뛰기</a><aside class="native-sidebar" aria-label="관리 메뉴"><a class="native-brand" href="${esc(state.home)}">CREO<small>운영 관리</small></a><details id="native-menu"><summary>메뉴</summary><nav aria-label="전체 관리 메뉴"><a href="${esc(state.home)}">운영 홈</a>${Model.quickLinks(state).map(e=>link(e,e.key===key||e.key==='shipping')).join('')}<details class="native-all-tools"><summary>전체 도구</summary><nav>${groups.map(g=>link({label:g.label,href:Model.home(state,g.entries[0].key)},g.id===entry.group)).join('')}</nav></details></nav></details></aside><div class="native-main"><header class="native-top"><div class="native-heading"><h1>${esc(entry.label)}</h1><span>${esc(state.label)}</span></div><div class="native-top-actions"><button id="native-context-toggle" type="button" aria-controls="native-scope" aria-expanded="false">방송일 변경</button><details class="native-displays"><summary>P1~P4</summary><nav aria-label="송출 화면">${Model.displays(state).map(e=>link({...e,label:e.label+' 미리보기',external:true})).join('')}</nav></details></div></header><section id="native-scope" class="native-scope" aria-label="작업 회차" hidden><label>프로그램<select id="native-family">${Home.families(catalog,state.channel.id).map(c=>`<option value="${esc(c.id)}"${c.id===Home.family(state.channel)?' selected':''}>${esc(c.name)}</option>`).join('')}</select></label><label>방송일 · 회차<select id="native-round">${catalog.rounds.filter(r=>r.familyId===Home.family(state.channel)).map(r=>`<option value="${esc(Home.key(r))}"${Home.key(r)===Home.key(state.round)?' selected':''}>${esc(r.name)}</option>`).join('')}</select></label></section><nav class="native-task-nav" aria-label="현재 업무의 세부 메뉴">${(related?.entries||[]).map(e=>link(homeLink(e),e.key===key)).join('')}</nav><div class="native-task-picker"><label for="native-task-select">업무</label><select id="native-task-select">${(related?.entries||[]).map(e=>`<option value="${esc(e.key)}"${e.key===key?' selected':''}>${esc(e.label)}</option>`).join('')}</select></div><p id="native-navigation-status" role="status" hidden></p><div id="native-work" tabindex="-1"></div></div>`;
  shell.querySelector('.native-displays summary').textContent='P1~P4';
  if(mobile.matches)for(const a of shell.querySelectorAll('a')){const resolved=Model.resolve(a.getAttribute('href'),state);if(resolved){const target=Model.mobileHref(state,resolved.key,location.search);if(target)a.href=target;}}
  document.body.appendChild(shell);shell.querySelector('#native-work').appendChild(content);document.body.classList.add('native-operator');document.querySelector('body>creo-operator-pipeline')?.setAttribute('hidden','');
  if(!document.getElementById('operator-native-shell-style')){const style=document.createElement('link');style.id='operator-native-shell-style';style.rel='stylesheet';style.href='/operator-native-shell.css?v=20261129-unified';document.head.appendChild(style);}
  shell.querySelector('#native-work').classList.add('operator-workspace');
  if(!document.getElementById('operator-workspace-style')){const workspaceStyle=document.createElement('link');workspaceStyle.id='operator-workspace-style';workspaceStyle.rel='stylesheet';workspaceStyle.href='/operator-workspace.css?v=20261129-unified';document.head.appendChild(workspaceStyle);}
  const $=id=>shell.querySelector('#'+id),desktop=window.matchMedia('(min-width:1200px)'),menu=$('native-menu');
  const toggle=$('native-context-toggle');
  const compactTitle=()=>{
   toggle.textContent=mobile.matches?(Model.compactRound?.(state)||state.label):'방송일 변경';
   toggle.setAttribute('aria-label',state.label+' 방송일 변경');
  };
  compactTitle();mobile.addEventListener('change',compactTitle);
  menu.open=desktop.matches;desktop.addEventListener('change',()=>{menu.open=desktop.matches;});
  if(!Model.displays(state).length)shell.querySelector('.native-displays').hidden=true;
  let busy=false,senderDirty=false;
  const navigationStatus=$('native-navigation-status');
  const allowed=()=>{if(busy){navigationStatus.hidden=false;navigationStatus.textContent='진행 중인 배송 작업이 끝난 뒤 이동해 주세요.';return false;}if(senderDirty&&!window.confirm('저장하지 않은 보내는 분 정보가 있습니다. 이 화면을 떠날까요?'))return false;senderDirty=false;return true;};
  document.addEventListener('creo:native-operator-state',e=>{if(typeof e.detail?.busy==='boolean')busy=e.detail.busy;if(e.detail?.saved===true)senderDirty=false;if(!busy)navigationStatus.hidden=true;});
  if(key==='dodosi')document.getElementById('sender-form')?.addEventListener('input',()=>{senderDirty=true;});
  shell.addEventListener('click',e=>{const a=e.target.closest?.('a');if(!a||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||a.target==='_blank'||a.hasAttribute('download')||a.getAttribute('href')?.startsWith('#'))return;if(!allowed())e.preventDefault();});
  window.addEventListener('beforeunload',e=>{if(senderDirty){e.preventDefault();e.returnValue='';}});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!desktop.matches&&menu.open){menu.open=false;menu.querySelector('summary').focus();}});
  document.addEventListener('pointerdown',e=>{if(!desktop.matches&&menu.open&&!menu.contains(e.target))menu.open=false;});
  $('native-context-toggle').addEventListener('click',()=>{const panel=$('native-scope');panel.hidden=!panel.hidden;$('native-context-toggle').setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden)$('native-family').focus();});
  const open=round=>{if(!round||!allowed())return false;const next=Home.selection(catalog,catalog.rounds,catalog.activeChannelId,'?'+new URLSearchParams({channel:round.channelId,...(round.archiveId?{archive:round.archiveId}:{})}));location.assign(Model.routes(next)[key]||Model.home(next,'shipping'));return true;};
  $('native-round').addEventListener('change',e=>{if(!open(catalog.rounds.find(r=>Home.key(r)===e.target.value)))e.target.value=Home.key(state.round);});
  $('native-family').addEventListener('change',e=>{const choices=catalog.rounds.filter(r=>r.familyId===e.target.value);if(!open(choices.find(r=>r.channelId===catalog.activeChannelId&&!r.archiveId)||choices.find(r=>!r.archiveId)||choices[0]))e.target.value=Home.family(state.channel);});
  $('native-task-select').addEventListener('change',e=>{const target=Model.entry(state,e.target.value);if(target&&allowed())location.assign(homeLink(target).href);else e.target.value=key;});
 }catch(_){/* Keep the original authenticated dispatch page usable on catalog failure. */}
});
