(() => {
 'use strict';
 const q=new URLSearchParams(location.search),api=window.CreoBroadcastAtelierPreview,image=document.getElementById('background'),fixed=q.get('theme'),channel=q.get('channel')||'';
 let timer,pending=false,current='';
 function show(id){const next=api.resolve(id)?.background||'';if(next===current)return;current=next;image.hidden=true;if(next)image.src=next;else image.removeAttribute('src');}
 image.addEventListener('load',()=>{image.hidden=!current;});image.addEventListener('error',()=>{image.hidden=true;current='';});
 async function refresh(){
  if(pending||document.hidden)return;pending=true;
  try{const response=await fetch('/api/platform/channels/'+encodeURIComponent(channel)+'/broadcast?page=1',{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error('background unavailable');const data=await response.json();if(data.channel?.id!==channel)throw Error('channel mismatch');show(data.channel.broadcastTheme);}catch{show('');}finally{pending=false;}
 }
 function start(){clearInterval(timer);if(!document.hidden){refresh();timer=setInterval(refresh,30000);}}
 if(fixed!==null){show(fixed);return;}
 if(!/^[a-z0-9][a-z0-9-]{0,79}$/.test(channel))return;
 document.addEventListener('visibilitychange',start);window.addEventListener('pagehide',()=>clearInterval(timer));start();
})();
