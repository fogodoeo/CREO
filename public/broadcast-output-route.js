(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else{root.CreoBroadcastOutputRoute=api;const target=api.destination(root.location.search);if(target){root.__creoBackgroundOnly=true;root.location.replace(target);}}})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 function destination(search){
  const query=new URLSearchParams(search);if(query.get('page')!=='4')return '';
  const next=new URLSearchParams();
  if(query.has('previewTheme'))next.set('theme',query.get('previewTheme'));
  else if(query.has('theme'))next.set('theme',query.get('theme'));
  else if(query.has('channel'))next.set('channel',query.get('channel'));
  return '/broadcast-background.html'+(next.size?'?'+next.toString():'');
 }
 return Object.freeze({destination});
});
