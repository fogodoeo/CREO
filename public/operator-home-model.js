(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./channel-runtime'):root.CreoChannelRuntime);if(typeof module==='object'&&module.exports)module.exports=api;else root.CreoOperatorHome=api;})(typeof window!=='undefined'?window:globalThis,function(Runtime){
 'use strict';
 const national=c=>c?.id==='national-cre'||c?.nationalRound?.parentId==='national-cre';
 const family=c=>national(c)?'national-cre':/^(?:creyon|clab)(?:-|$)/.test(c.id)?'clab':/^(jjunine|rtb)(?:-\d{8})?$/.exec(c.id)?.[1]||c.id;
 const key=r=>r.channelId+(r.archiveId?'@'+r.archiveId:'');
 function home(channelId,archiveId=''){return '/main?'+new URLSearchParams({channel:channelId,...(archiveId?{archive:archiveId}:{})});}
 function selection(catalog,rounds,activeId,search){
  const q=new URLSearchParams(search),id=q.get('channel')||activeId,archive=q.get('archive')||'';
  const channel=catalog.channels.find(c=>c.id===id);
  if(!channel)throw Error('선택한 채널을 찾을 수 없습니다. 운영 홈에서 다시 선택해 주세요.');
  const round=rounds.find(r=>r.channelId===id&&(r.archiveId||'')===archive);
  if(!round)throw Error('선택한 회차를 찾을 수 없습니다. 회차 목록을 새로고침해 주세요.');
  if(round.scopeError)throw Error(round.scopeError);
  return {channel,round,archiveId:archive,label:round?.name||channel.name,finished:round.phase==='finished'||!!archive||['archived','history'].includes(round.status),active:!archive&&id===activeId,home:home(id,archive)};
 }
 function links(s){
  const c=s.channel,id=c.id,arch=s.archiveId,extra=arch?{archive:arch}:{},r=Runtime.channelRoutes(id);
  const result={home:s.home,shipping:Runtime.routeUrl('shipping',id,extra),shippingStatus:Runtime.routeUrl('shippingStatus',id,extra),print:Runtime.routeUrl('print',id,extra),report:'/settlement-report.html?'+new URLSearchParams({channel:id,...extra}),settings:arch?'':r.settings,archives:arch?'':r.archives};
  result.organizer=c.dataAdapter==='platform'&&c.features?.auction!==false&&Runtime.operationalFeatureAvailable(c,'shipping')?Runtime.routeUrl('organizer',id,extra):'';
  if(!arch&&['active','draft'].includes(c.status)){
   result.workspace=c.dataAdapter==='legacy-cdcup'&&c.legacy?.managementUrl?Runtime.preserveChannel(c.legacy.managementUrl,id):r.workspace;
   result.broadcast=Runtime.operationalFeatureAvailable(c,'broadcast')?r.control:'';result.captures=r.captures;
   result.parge=c.dataAdapter==='platform'&&Runtime.operationalFeatureAvailable(c,'shipping')&&(s.finished||(c.shippingDefaults?.enabledCarriers||['parge']).includes('parge'))?'/parge-dispatch.html?channel='+encodeURIComponent(id):'';
   result.dodosi=c.dataAdapter==='platform'&&Runtime.operationalFeatureAvailable(c,'shipping')&&(c.shippingDefaults?.enabledCarriers||[]).includes('dodosi')?'/dodosi-dispatch.html?channel='+encodeURIComponent(id):'';
   const theme=national(c)?'national':c.broadcastProfile==='basic-dice'?'ryangecko':'academy';
   result.pinball='/roulette/?'+new URLSearchParams({channel:id,channelName:s.label,theme});
   if(c.features?.survey===true&&c.pages?.survey)result.survey=Runtime.preserveChannel(c.pages.survey,id);
  }
  if(!Runtime.operationalFeatureAvailable(c,'shipping')){result.shipping='';result.shippingStatus='';result.report='';}
  if(c.features?.auction===false){result.workspace='';result.print='';}
  if(c.dataAdapter==='legacy-cdcup'||c.features?.auction===false)result.report='';
  if(national(c)){
   result.rounds='/national-rounds.html?'+new URLSearchParams({channel:id,...extra});
   result.bookings='/organizer-bookings.html?'+new URLSearchParams({channel:'national-cre',...(s.round?.date?{broadcastDate:s.round.date,returnChannel:id}:{})});
   result.intake='/vendor-entry-review.html?'+new URLSearchParams({channel:'national-cre',...(s.round?.date?{broadcastDate:s.round.date}:{})});
  }else result.rounds=r.archives;
  return result;
 }
 function families(catalog,selectedId=''){
  const channels=catalog.channels.filter(c=>!c.id.startsWith('checkout-test-'));
  const selected=channels.find(c=>c.id===selectedId);
  // Retired programs leave the routine picker. Their records and explicit links
  // remain available, including previous rounds of a still-operating program.
  const visible=new Set(channels.filter(c=>c.status!=='archived').map(family));
  if(selected)visible.add(family(selected));
  const names={'national-cre':'전국크레자랑',clab:'씨랩 · 크레용',jjunine:'쭌이네',rtb:'RTB'};
  return [...new Map(channels.filter(c=>visible.has(family(c))).map(c=>[family(c),{id:family(c),name:Object.hasOwn(names,family(c))?names[family(c)]:c.name}])).values()];
 }
 // The date has its own column. Remove only a complete matching date, never
 // a number from a vendor name or a different day with the same prefix.
 function roundName(round){
  const raw=String(round.name||'').trim();
  if(!/^\d{4}-\d\d-\d\d$/.test(round.date))return raw;
  const [year,month,day]=round.date.split('-').map(Number);
  const token=new RegExp('(^|[\\s·|])(?:'+year+'(?:년\\s*|[./-]))?0?'+month+'(?:월\\s*|[./-])0?'+day+'일?(?=$|[\\s·|])','g');
  const name=raw.replace(token,' ').replace(/^[\s·|–-]+|[\s·|–-]+$/g,'')
    .replace(/[·|]\s*[·|]/g,'·').replace(/\s+/g,' ').trim();
  if(round.date==='2026-12-15'&&name==='RTB')return 'RTB 첫 방송';
  if(round.date==='2026-12-20'&&/^씨랩\s*·?\s*노[말멀]편$/.test(name))return '씨랩 노멀 특집';
  return name||raw;
 }
 function agenda(rounds,filter='upcoming'){
  return rounds.filter(r=>!r.scopeError&&(filter==='all'||(filter==='past')===(r.phase==='finished'||!!r.archiveId||['archived','history'].includes(r.status))))
   .sort((a,b)=>filter==='past'?(b.date||'').localeCompare(a.date||''):Number(b.phase==='live')-Number(a.phase==='live')||(a.date||'9999').localeCompare(b.date||'9999')||a.name.localeCompare(b.name,'ko'));
 }
 return {national,family,key,home,selection,links,families,agenda,roundName};
});
