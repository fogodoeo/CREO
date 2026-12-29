'use strict';
// Start only the selected page's own initial GET. A tab tap can start that
// request alongside its document, never before the user's navigation.
(function(scope){
  if(scope.OngMobile||scope.OngFirstRead||document.readyState==='complete')return;
  // Only a failed transfer of a required entry script can replace startup.
  // Later tab errors stay inside the working view. Never retry a transaction.
  const root=document.documentElement;
  if(scope===scope.top&&root.hasAttribute?.('data-ong-boot')){
    // Never hold up the initial GET, a fast entry or an in-app tab switch.
    const launch=()=>{
      if(!root.hasAttribute('data-ong-boot')||root.hasAttribute('data-ong-unavailable'))return;
      if(!document.body){document.addEventListener('DOMContentLoaded',launch,{once:true});return}
      if(document.querySelector('ong-mobile:not([hidden]),[data-ong-launch],dialog[open]'))return;
      const mark=document.createElement('div');
      mark.hidden=true; // Only the startup stylesheet can show it.
      mark.setAttribute('data-ong-launch','');
      mark.setAttribute('data-ong-keep','');
      mark.setAttribute('role','status');
      if(scope.navigator?.connection?.saveData)mark.setAttribute('data-static','');
      mark.innerHTML='<span class="od-launch-symbol" aria-hidden="true"><img alt="" width="326" height="273" decoding="async" loading="lazy" fetchpriority="low"></span>'+
        '<strong>옹동2</strong><span class="od-launch-by"><b>IN</b> 하이딩플레이스</span>'+
        '<span class="od-launch-progress"><span>불러오는 중</span></span>';
      const image=mark.querySelector('img'),still='/ong/media/3d/ong.webp';
      // Use only an already displayed local still while login decodes its animated WebP.
      image.onload=()=>{if(mark.isConnected)root.style.setProperty('--od-entry-still','url('+still+')')};
      image.onerror=()=>image.parentElement?.remove();
      image.src=still;
      document.body.append(mark);
      if(scope.MutationObserver){
        const done=new scope.MutationObserver(()=>{
          if(root.hasAttribute('data-ong-boot')&&!root.hasAttribute('data-ong-unavailable'))return;
          done.disconnect();mark.remove();
        });
        done.observe(root,{attributes:true,attributeFilter:['data-ong-boot','data-ong-unavailable']});
      }
    };
    scope.setTimeout?.(launch,280);
    const failed=event=>{
      const node=event.target;
      if(node?.tagName!=='SCRIPT'||node.async||!node.src)return;
      const url=new URL(node.src,location.href);
      if(url.origin===location.origin&&/^\/ong-(?:(?:workspace|vendor-(?:access|broadcast|entries|checkout))-tab|buyer-shipping-\d+)\.js$/.test(url.pathname))
        root.setAttribute('data-ong-unavailable','');
    };
    document.addEventListener('error',failed,true);
    document.addEventListener('DOMContentLoaded',()=>{
      document.removeEventListener('error',failed,true);
      if(!root.hasAttribute('data-ong-unavailable'))return;
      root.removeAttribute('data-ong-boot');
      const main=document.createElement('main'),title=document.createElement('h1'),retry=document.createElement('button');
      main.setAttribute('data-ong-retry','');
      title.textContent='화면을 불러오지 못했어요';
      retry.type='button';retry.textContent='다시 열기';
      retry.onclick=()=>location.reload();
      main.append(title,retry);document.body.replaceChildren(main);
      retry.focus({preventScroll:true});
    },{once:true});
  }
  // Older in-app browsers may install the regular client's timeout shim later.
  if(typeof AbortSignal==='undefined'||typeof AbortSignal.timeout!=='function'||typeof fetch!=='function')return;
  function plan(address,page){
    const {pathname,search,origin,protocol,hostname}=address;
    if(origin!==location.origin)return;
    if(protocol!=='https:'&&!(protocol==='http:'&&['localhost','127.0.0.1'].includes(hostname)))return;
    const q=new URLSearchParams(search);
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
    return {target,headers};
  }
  function start({target,headers},signal=AbortSignal.timeout(20000)){
    const response=fetch(target,{cache:'no-store',credentials:'same-origin',priority:'high',headers,signal});
    response.catch(()=>{}); // The page controller handles retries and errors.
    return response;
  }
  const page=document.documentElement.dataset.ongRoute;
  if(scope===scope.top&&page?.startsWith('vendor-')&&typeof AbortController==='function'){
    scope.OngPrepareScreen=href=>{
      const address=new URL(href,location.href);
      const route=/^\/(vendor-(?:checkout|entries|broadcast|access))\.html$/.exec(address.pathname)?.[1];
      const expected=route&&plan(address,route);
      if(!expected)return;
      const controller=new AbortController();
      const initial=start(expected,controller.signal);
      const timer=setTimeout(()=>controller.abort(),20000);
      const done=()=>clearTimeout(timer);
      initial.then(done,done);
      let claimed=false;
      return {
        ready:initial.then(response=>response.status,()=>0),
        take(target){
          if(claimed||controller.signal.aborted||target!==expected.target)return null;
          claimed=true;return initial;
        },
        cancel(){done();controller.abort()}
      };
    };
  }
  const expected=plan(location,page);
  if(!expected)return;
  const {target}=expected;
  let handed;
  try{
    if(scope.frameElement?.hasAttribute('data-ong-screen'))
      handed=scope.parent.OngScreens?.claim?.(scope,target);
  }catch{}
  const initial=handed||start(expected);
  const origin=location.origin;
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
