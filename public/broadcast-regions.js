(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CreoBroadcastRegions=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const groups=Object.freeze([
  {id:'seoul-incheon',label:'서울·인천',aliases:['서울인천','서울','인천']},
  {id:'gyeonggi',label:'경기',aliases:['경기']},
  {id:'jeolla-chungcheong',label:'전라·충청',aliases:['전라충청','전라','충청']},
  {id:'daegu-gyeongbuk',label:'대구·경북',aliases:['대구경북','대구','경북']},
  {id:'busan-ulsan-gyeongnam',label:'부울경',aliases:['부울경','부산울산경남','부산','울산','경남']}
 ]);
 const compact=value=>String(value||'').replace(/[\s·ㆍ,/|._-]/g,'');
 function identify(value){const raw=String(value||'').trim(),text=compact(raw);if(!text)return '';const direct=groups.find(g=>g.id===raw);if(direct)return direct.label;const found=groups.filter(g=>g.aliases.some(a=>text.includes(a)));return found.length===1?found[0].label:'';}
 function resolve(channel){
  if(!channel)return '';
  for(const value of [channel.nationalRound?.regionId,channel.nationalRound?.region,channel.nationalRound?.regionName,channel.regionId,channel.region,channel.broadcastDefaults?.region]){const label=identify(value);if(label)return label;}
  // Existing rounds store the region in their public title, not in a separate region field.
  for(const value of [channel.name,channel.shortName,channel.broadcastDefaults?.page3Title]){const label=identify(value);if(label)return label;}
  return '';
 }
 return Object.freeze({groups,identify,resolve});
});
