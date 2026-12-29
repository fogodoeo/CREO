'use strict';
(function(scope){
 const doc=scope.document,el=(tag,content,style)=>{
   const n=doc.createElement(tag);
   if(content)n.textContent=content;
   if(style)n.className=style;
   return n;
 };
 const call=(body)=>scope.CreoPlatform.api('round-pickup',{method:'POST',body:JSON.stringify(body)});
 function configure(host,channel){
   host.replaceChildren();host.open=false;host.hidden=true;host.ontoggle=null;
   const date=channel?.nationalRound?.date||channel?.shippingDefaults?.deliverySchedule?.auctionDate;
   if(!date||channel.dataAdapter!=='platform'||!['draft','active'].includes(channel.status))return;
   const event=channel.id,request=opts=>call({...opts,event,date});
   const head=el('summary','회차별 매장 직수령'),note=el('p','','hint'),list=el('div',null,'round-stores-list');
   const query=el('input');query.type='search';query.placeholder='업체 검색';query.setAttribute('aria-label','직수령 업체 검색');
   const refresh=el('button','새로고침','mini-btn');refresh.type='button';
   const tool=el('div',null,'round-stores-tool');tool.append(query,refresh);
   const hint=el('p',date+' 회차에만 적용돼요. 변경하면 바로 저장돼요.','hint');
   note.setAttribute('role','status');host.append(head,hint,tool,note,list);host.hidden=false;
   let generation=0,shops=[],saving=false,edit='';
   const current=g=>host.contains(list)&&generation===g;
   const control=(text,click)=>{
     const b=el('button',text,'mini-btn');b.type='button';b.onclick=click;return b;
   };
   async function save(row,enabled,address){
     if(saving||!host.contains(list)||row.reason)return;
     const id=++generation;saving=true;refresh.disabled=query.disabled=true;list.inert=true;
     note.textContent='저장 중…';
     try{
       const next=await request({action:'save',vendorId:row.vendorId,revision:row.revision,enabled,address});
       if(!current(id))return;
       Object.assign(row,next);edit='';draw();
       note.textContent=row.label+' 직수령을 '+(enabled?'저장했어요.':'껐어요.');
       list.querySelector('[data-focus="'+shops.indexOf(row)+'"]')?.focus({preventScroll:true});
     }catch(err){
       if(current(id))note.textContent=err.message||'저장하지 못했어요. 새로고침 후 다시 시도해 주세요.';
     }finally{
       if(current(id)){list.inert=saving=refresh.disabled=query.disabled=false;}
     }
   }
   function draw(){
     list.replaceChildren();
     const filter=s=>s.replace(/\s/g,'').toLowerCase(),term=filter(query.value);
     head.textContent='회차별 매장 직수령 ('+shops.filter(r=>r.enabled).length+'곳)';
     for(const row of shops){
       if(!filter(row.label).includes(term))continue;
       const id=shops.indexOf(row),box=el('div',null,'round-store'),info=el('div');
       info.append(el('strong',row.label));
       const sub=row.reason||row.address||(row.enabled&&row.configured?'기본 수령지':'');
       if(sub)info.append(el('p',sub,'hint'));
       const begin=()=>{edit=row.vendorId;draw();list.querySelector('input')?.focus()};
       const toggle=control(row.enabled?'켜짐':'꺼짐',()=>row.enabled?save(row,false,''):begin());
       toggle.dataset.focus=id;toggle.setAttribute('role','switch');
       toggle.setAttribute('aria-label',row.label+' 직수령');toggle.setAttribute('aria-checked',String(row.enabled));
       toggle.disabled=!!row.reason;
       const buttons=el('div',null,'round-controls');
       if(row.enabled&&!row.reason)buttons.append(control('주소',begin));
       buttons.append(toggle);box.append(info,buttons);
       if(edit===row.vendorId){
         const input=el('input');input.value=row.address||row.storeAddress||'';input.maxLength=160;
         input.placeholder='도로명, 건물번호, 상세 주소';input.setAttribute('aria-label',row.label+' 이번 회차 매장 주소');
         const apply=()=>save(row,true,input.value.trim());
         input.onkeydown=ev=>{if(ev.key==='Enter'&&!ev.isComposing){ev.preventDefault();apply()}};
         const actions=el('div',null,'round-controls');
         actions.append(control('취소',()=>{edit='';draw()}),control(row.enabled?'주소 저장':'직수령 켜기',apply));
         box.append(input,actions);
       }
       list.append(box);
     }
     if(!list.childElementCount)list.append(el('p',term?'일치하는 업체가 없어요.':'이번 회차에 배정된 업체가 없어요.','hint'));
   }
   async function load(){
     if(saving||!host.contains(list))return;
     const n=++generation;edit='';refresh.disabled=true;list.inert=true;note.textContent='업체 확인 중…';
     try{
       const result=await request({action:'read'});
       if(!current(n))return;
       shops=result.shops;note.textContent='';draw();
     }catch(err){if(current(n))note.textContent=err.message||'회차를 다시 확인해 주세요.'}
     finally{if(current(n)){list.inert=false;refresh.disabled=false}}
   }
   query.oninput=()=>{edit='';draw()};
   query.onkeydown=ev=>{if(ev.key==='Enter')ev.preventDefault()};
   refresh.onclick=load;
   host.ontoggle=()=>{if(host.open)load()};
 }
 scope.CreoOperatorPickup=Object.freeze({configure});
})(window);
