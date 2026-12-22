(function(root){
 'use strict';
 const mode='grand-1223',campaign='jeoncre-grand-20261223';
 const invalid=()=>new Error('포스터를 모두 받지 못했어요. 다시 시도해 주세요.');
 async function catalogue(request,signal){
  for(let i=0;i<2;i++){
   const current=await request();
   signal.throwIfAborted();
   const version=current.partners?.version;
   const shown=current.templates?.some(t=>t.id===campaign&&t.active!==false&&
    t.blocks.some(b=>b.type==='image'&&b.src==='/promo-assets/jeoncre-grand-20261223-v1.jpg'));
   if(!shown||!version)throw new Error('대자랑 원고가 변경됐어요. 목록을 새로고침해 주세요.');
   try{
    const data=await request({action:'partner-image',mode,catalogVersion:version,requestId:crypto.randomUUID()});
    signal.throwIfAborted();
    if(data.mode!==mode||data.catalogVersion!==version||!Array.isArray(data.images)||data.images.length<3||
       data.images.length>60||data.count+data.missing!==current.partners.count||
       data.images.slice(1,-1).reduce((n,image)=>n+image.count,0)!==data.count)throw invalid();
    return data;
   }catch(e){if(i||e.status!==409)throw e;}
  }
 }
 async function download(page,index,signal,fetcher,origin){
  const url=new URL(page.src,origin);
  const permit=page.kind==='business-permits'&&/^\/api\/platform\/promo-library\/permit-[a-f0-9]{64}-[1-9]\d?\.png$/.test(url.pathname);
  if(url.origin!==origin||(!permit&&!/^\/(?:promo-assets\/jeoncre-grand-20261223-|api\/(?:media\/public\/)?broadcast-assets\/national-cre\/promo-partners-)/.test(url.pathname)))throw invalid();
  const response=await fetcher(url.href,{credentials:'omit',signal,mode:'cors'});
  if(!response.ok||Number(response.headers.get('content-length'))>6000000)throw invalid();
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes.length>6000000||bytes.length<12)throw invalid();
  const ext=bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71?'png':
    bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'jpg':'';
  if(!ext)throw invalid();
  const label=page.title.replace(/[\\/:*?"<>|\s]+/g,'_').slice(0,70);
  const name=String(index+1).padStart(2,'0')+'_'+label+'.'+ext;
  return {name,bytes,type:ext==='png'?'image/png':'image/jpeg'};
 }
 async function prepare(data,signal,fetcher=fetch,origin=location.origin){
  // Bound simultaneous downloads on mobile. Never offer a partial set if a
  // server error or cancelled request interrupts the sequence.
  const files=[];
  for(let i=0;i<data.images.length;i+=3){
   signal.throwIfAborted();
   files.push(...await Promise.all(data.images.slice(i,i+3).map((p,j)=>download(p,i+j,signal,fetcher,origin))));
  }
  return files;
 }
 function mount(dialog,request,bundle){
  if(!dialog)return;
  const el=selector=>dialog.querySelector(selector);
  const status=el('#grand-pack-status'),retry=el('#grand-pack-retry'),pack=el('#grand-pack');
  const grid=el('.grand-sheets'),footer=el('.grand-actions');
  let controller,opener;
  const links=[];
  function clear(){
   controller?.abort();
   controller=null;
   grid.hidden=footer.hidden=retry.hidden=true;
   grid.replaceChildren();
   pack.removeAttribute('href');
   for(const href of links.splice(0))URL.revokeObjectURL(href);
  }
  function link(blob){
   const url=URL.createObjectURL(blob);
   links.push(url);
   return url;
  }
  async function show(){
   clear();
   controller=new AbortController();
   const cancel=controller,signal=controller.signal;
   const timer=setTimeout(()=>cancel.abort(new DOMException('Timeout','TimeoutError')),60000);
   status.textContent='최신 명단으로 지역별 포스터를 준비하고 있어요.';
   grid.setAttribute('aria-busy','true');
   try{
    const data=await catalogue(request,signal);
    const files=await prepare(data,signal);
    signal.throwIfAborted();
    if(!dialog.open||controller!==cancel)return;
    const zip=bundle.zip(files);
    const cards=files.map((file,i)=>{
     const a=document.createElement('a'),img=new Image(),caption=document.createElement('span');
     a.href=link(new Blob([file.bytes],{type:file.type}));
     a.download=file.name;
     a.target='_blank';a.rel='noopener';
     a.setAttribute('aria-label',data.images[i].title+' 포스터 저장');
     a.setAttribute('aria-description',data.images[i].alt);
     img.alt=data.images[i].alt;img.width=1080;
     if(data.images[i].kind!=='business-permits')img.height=1350;else img.style.objectFit='contain';
     img.src=a.href;
     caption.textContent=i===files.length-1?'특별 패널·후원사':data.images[i].title;
     a.append(img,caption);
     return a;
    });
    await Promise.all(cards.map(async a=>{
     const img=a.firstChild;
     await img.decode();
     if(img.naturalWidth!==1080||img.naturalHeight!==1350)throw invalid();
    }));
    signal.throwIfAborted();
    if(!dialog.open||controller!==cancel)return;
    grid.replaceChildren(...cards);
    pack.href=link(zip);
    pack.download='전국크레大자랑_포스터_'+files.length+'장.zip';
    pack.textContent='포스터 '+files.length+'장 ZIP 저장';
    status.textContent='포스터를 누르면 한 장씩 저장할 수 있어요.'+
     (data.missing?' 로고가 없는 '+data.missing+'곳은 제외했어요.':'');
    grid.hidden=footer.hidden=false;
   }catch(e){
    if(controller!==cancel||!dialog.open)return;
    clear();
    status.textContent=signal.reason?.name==='TimeoutError'?'포스터 준비 시간이 길어졌어요. 다시 시도해 주세요.':
     e.name==='TypeError'||e.name==='EncodingError'?invalid().message:e.message;
    retry.hidden=false;
   }finally{
    clearTimeout(timer);
    if(controller===cancel||!controller)grid.removeAttribute('aria-busy');
   }
  }
  document.addEventListener('click',e=>{
   const button=e.target.closest('button[data-posters]');
   if(!button||dialog.open)return;
   opener=button;
   dialog.showModal();
   dialog.querySelector('.dialog-scroll').scrollTop=0;
   show();
  });
  retry.onclick=show;
  dialog.addEventListener('close',()=>{
   if(dialog.open)return;
   clear();
   if(opener?.isConnected)opener.focus();
   opener=null;
  });
  window.addEventListener('pagehide',()=>{clear();if(dialog.open)dialog.close();});
 }
 if(typeof module==='object'&&module.exports)module.exports={catalogue,prepare};
 else root.CreoGrandDownload={mount};
})(typeof window==='undefined'?{}:window);
