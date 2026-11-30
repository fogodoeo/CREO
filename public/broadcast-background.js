(() => {
 'use strict';
 const query=new URLSearchParams(location.search),api=window.CreoBroadcastAtelierPreview,image=document.getElementById('background');
 const channel=query.get('channel')||'',fixed=query.has('theme')&&!channel,interval=5000,layer=['all','background','info'].includes(query.get('layer'))?query.get('layer'):'all';
 let timer,pending=false,sequence=0,controller=null,current='',theme='',channelData=null,sourceState={},sourceVendors=[],previewState=null,previewVendors=null,lastRevision=null,lastFullAt=0;
 const state=value=>{document.body.dataset.backgroundState=value;};
 function announce(){
  document.body.dataset.backgroundTheme=theme;
  document.body.dataset.backgroundChannel=channelData?.id||'';
  // Optional theme-specific signage receives public channel data, never a separate lookup.
  document.body.dataset.backgroundLayer=layer;
  window.dispatchEvent(new window.CustomEvent('creo-background-theme',{detail:{theme,channel:channelData,state:{...sourceState,...previewState},vendors:previewVendors||sourceVendors,layer,region:channelData?'':query.get('region')||''}}));
 }
 function show(id,data=null,settings=sourceState){
  const preset=api.supported(id)?api.resolve(id):null,config={...settings,...previewState},next=layer!=='info'&&config.page4BackgroundOn!==false?preset?.background||'':'';
  theme=preset?.id||'';channelData=data;sourceState=settings;announce();
  if(next===current){if(!next)state(theme||channelData?'ready':'empty');announce();return;}
  current=next;image.hidden=true;
  if(next){state('loading');image.src=next;}
  else{image.removeAttribute('src');state(theme||channelData?'ready':'empty');announce();}
 }
 image.addEventListener('load',()=>{if(current&&image.getAttribute('src')===current){image.hidden=false;state('ready');announce();}});
 image.addEventListener('error',()=>{image.hidden=true;current='';state('error');announce();});
 async function read(path,signal){
  const response=await fetch('/api/platform/channels/'+encodeURIComponent(channel)+'/'+path,{cache:'no-store',signal});
  if(!response.ok)throw Error('background unavailable');
  return response.json();
 }
 async function refresh(force=false,run=sequence){
  if(pending||document.hidden||run!==sequence)return;
  pending=true;controller=typeof AbortController==='function'?new AbortController():null;
  const deadline=AbortSignal.timeout(10000),signal=controller&&typeof AbortSignal.any==='function'?AbortSignal.any([controller.signal,deadline]):deadline;
  try{
   let shouldRead=force||lastRevision===null||Date.now()-lastFullAt>=60000;
   if(!shouldRead){
    const pulse=await read('broadcast-pulse',signal);if(run!==sequence)return;
    const next=String(pulse.revision??0);shouldRead=next!==lastRevision;
   }
   if(shouldRead){
    const data=await read('broadcast?page=1',signal);if(run!==sequence)return;
    if(data.channel?.id!==channel)throw Error('channel mismatch');
    lastRevision=String(data.revision??0);lastFullAt=Date.now();sourceVendors=window.CreoP4Vendors.catalog(data.page4Vendors);show(data.channel.broadcastTheme,data.channel,data.state||{});
   }
  }catch{if(run===sequence){lastRevision=null;show('');state('error');}}
  finally{if(run===sequence){pending=false;controller=null;}}
 }
 function stop(){clearInterval(timer);controller?.abort();sequence++;pending=false;controller=null;}
 function start(){stop();if(!document.hidden){void refresh(true);timer=setInterval(()=>void refresh(false),interval);}}
 state('empty');
 if(query.get('editor')==='1')window.addEventListener('message',event=>{if(event.origin!==location.origin||event.source!==window.parent||event.data?.type!=='creo-p4-preview'||event.data.channelId!==channel)return;previewState=window.CreoP4Composition?.normalize(event.data.state)||null;previewVendors=window.CreoP4Vendors.catalog(event.data.vendors);show(theme||channelData?.broadcastTheme,channelData,sourceState);});
 if(fixed){show(query.get('theme'));return;}
 if(!/^[a-z0-9][a-z0-9-]{0,79}$/.test(channel))return;
 document.addEventListener('visibilitychange',start);window.addEventListener('pagehide',stop);start();
})();
