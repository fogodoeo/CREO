(function(){
 'use strict';
 try{if(window.parent===window||window.frameElement?.id!=='operator-frame'||!['/main','/main/','/index.html'].includes(window.parent.location.pathname))return;}catch{return;}
 if(document.documentElement.classList.contains('operator-embedded'))return;
 const send=(type,extra={})=>window.parent.postMessage({type,...extra},location.origin);
 window.addEventListener?.('creo:platform-data-changed',event=>{const channelId=event.detail?.channelId;if(typeof channelId==='string'&&channelId)send('creo:operator-data-changed',{channelId});});
 document.documentElement.classList.add('operator-embedded');document.documentElement.dataset.operatorPage=location.pathname.split('/').pop()||'roulette';
 if(new URLSearchParams(location.search).get('broadcastDate'))document.documentElement.dataset.operatorDated='true';
 const style=document.createElement('link');style.rel='stylesheet';style.href='/operator-embed.css?v=20261213-desk';document.head.appendChild(style);
 const params=new URLSearchParams(location.search);
 if(location.pathname==='/broadcast-studio.html'&&params.get('focus')==='p2'&&params.get('view')==='layout-2'){
  const header=document.querySelector('.studio .topbar');
  if(header){
   document.documentElement.dataset.operatorFocus='p2';
   const full=document.createElement('a');full.className='studio-full';full.textContent='송출 설정';
   full.href='/main?'+new URLSearchParams({channel:params.get('channel')||'',view:'broadcast'});
   header.append(full);
  }
 }
 // Private work surfaces share tokens; paper previews and public pages do not.
 if(['shipping.html','organizer-shipping.html','settlement-report.html','print.html','number-labels.html','vendor-entry-review.html','channel-workspace.html'].includes(document.documentElement.dataset.operatorPage)){
  const markWorkspace=()=>{document.body.classList.add('operator-workspace');if(document.documentElement.dataset.operatorPage==='print.html')document.body.classList.add('operator-workspace-print');};
  if(document.body)markWorkspace();else document.addEventListener('DOMContentLoaded',markWorkspace,{once:true});
  if(!document.getElementById('operator-workspace-style')){const workspaceStyle=document.createElement('link');workspaceStyle.id='operator-workspace-style';workspaceStyle.rel='stylesheet';workspaceStyle.href='/operator-workspace.css?v=20261129-unified';document.head.appendChild(workspaceStyle);}
 }
 // Resolve only known admin links. New windows, downloads, hash links and public
 // broadcast/buyer pages retain their existing behavior.
 const paths=new Set(['/main','/main/','/index.html','/channel-workspace.html','/broadcast-studio.html','/shipping.html','/shipping-status.html','/checkout-changes.html','/print.html','/settlement-report.html','/national-rounds.html','/organizer-bookings.html','/vendor-entry-review.html','/national-vendors.html','/operator-vendors.html','/channel-manager.html','/shipping-rates.html','/channel-archives.html','/capture-gallery.html','/parge-dispatch.html','/roulette/']);
 for(const path of ['/promo-center.html','/organizer-shipping.html','/capture-setup.html','/band-monitor.html','/band-members.html','/number-labels.html','/operator-drive.html','/monitor-download.html','/dodosi-dispatch.html'])paths.add(path);
 document.addEventListener('click',event=>{const a=event.target.closest?.('a');if(!a||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||a.target==='_blank'||a.hasAttribute('download'))return;const href=a.getAttribute('href');if(!href||href.startsWith('#'))return;const url=new URL(a.href,location.href);if(url.origin!==location.origin)return;if(!paths.has(url.pathname)||url.searchParams.has('broadcast')){a.target='_blank';a.rel='noopener';return;}event.preventDefault();send('creo:operator-link',{href:url.pathname+url.search+url.hash});});
 let editedForm=null;
 document.addEventListener('input',event=>{const form=event.target.closest?.('form');if(!form||form.dataset.managedDraft==='true'||event.target.type==='search'||event.target.type==='password')return;editedForm=form;send('creo:operator-dirty',{dirty:true});});
 const observer=new MutationObserver(()=>{if(editedForm&&(!editedForm.isConnected||editedForm.closest('[hidden]')||editedForm.closest('dialog:not([open])'))){editedForm=null;send('creo:operator-dirty',{dirty:false});}});
 observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','open']});
 document.addEventListener('submit',event=>{if(editedForm&&event.target===editedForm){editedForm=null;send('creo:operator-dirty',{dirty:false});}});
 document.addEventListener('reset',()=>{editedForm=null;send('creo:operator-dirty',{dirty:false});});
})();
