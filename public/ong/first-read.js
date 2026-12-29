'use strict';
// Start this page's own initial GET while the CSS and UI load. This is not a
// prefetch of adjacent tabs. Consume once, on this document and exact URL only.
(function(scope){
  if(scope.OngMobile||scope.OngFirstRead||document.readyState==='complete')return;
  // Older in-app browsers may install the regular client's timeout shim later.
  if(typeof AbortSignal==='undefined'||typeof AbortSignal.timeout!=='function'||typeof fetch!=='function')return;
  const {pathname,search,origin,protocol,hostname}=location;
  if(protocol!=='https:'&&!(protocol==='http:'&&['localhost','127.0.0.1'].includes(hostname)))return;
  const page=document.documentElement.dataset.ongRoute,q=new URLSearchParams(search);
  if(q.has('apiOrigin')||q.has('preview')||q.has('from')||q.has('error')||q.has('bookingCode'))return;
  let url,headers={};
  if(page==='vendor-access'){
    if(pathname!=='/vendor-access.html')return;
    let target=q.get('company');
    try{target||=sessionStorage.getItem('vendor-setup-company')}catch{return}
    url='vendor-access/session'+(!q.get('section')&&!target?'?home=1':'');
    headers={'Content-Type':'application/json','x-vendor-csrf':''};
  }else{
    const short=/^\/([svw])\/([A-Za-z0-9_-]{8,24})$/.exec(pathname);
    const code=q.get('code')||short?.[2]||'',token=q.get('token')||'';
    if(code?!/^[A-Za-z0-9_-]{8,24}$/.test(code):!token||token.length>500)return;
    if(short&&(page==='buyer-shipping')!==(short[1]==='s'))return;
    const args=new URLSearchParams(code?{code}:{token});
    const event=q.get('event')||'',round=q.get('round');
    if(page==='vendor-broadcast'){
      args.set('event','national-cre');
      url='vendor-bookings?'+args;
      headers={'Content-Type':'application/json'};
    }else if(page==='vendor-entries'){
      if(q.get('portal')&&q.get('section')==='profile')return;
      if(event)args.set('event',event);
      url='vendor-entries?'+args;
    }else if(page==='buyer-shipping'||page==='vendor-checkout'){
      if(round)args.set('round',round);
      url=page+'?'+(page==='vendor-checkout'?'event='+encodeURIComponent(event)+'&':'')+args;
    }else return;
  }
  const target=origin+'/api/platform/'+url;
  const initial=fetch(target,{cache:'no-store',credentials:'same-origin',priority:'high',headers,signal:AbortSignal.timeout(20000)});
  initial.catch(()=>{}); // The regular client reports failures and handles retries.
  function release(){
    if(scope.OngFirstRead===take)delete scope.OngFirstRead;
    scope.removeEventListener('pagehide',release);
    clearTimeout(timer);
  }
  function take(input){
    if(scope.OngFirstRead!==take)return null;
    release();
    return new URL(input,origin).href===target?initial:null;
  }
  const timer=setTimeout(release,15000);
  scope.addEventListener('pagehide',release,{once:true});
  scope.OngFirstRead=take;
})(window);
