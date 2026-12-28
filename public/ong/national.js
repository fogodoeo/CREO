'use strict';
(function(){
 const u=window.OngMobile,entries=window.OngEntries;
 if(!u||!entries)return;
 const {row,day,chevron,ic}=u;
 const $=id=>document.getElementById(id);
 const formRoles={sire:'부개체',dam:'모개체',sibling:'동배',hatchling:'해츨링'};
 const gender={female:'암컷',male:'수컷',unknown:'미구분'};
 let dateInView='',lastOwner='';
 function show(api){
  const {state,auctionItems,panelEntries,entryLimit,registrationOpen,intakeOpen}=api;
  const owner=state.vendor;
  const rounds=window.CreoVendorTasks.vendorBroadcasts(state)
    .filter(r=>!r.past||r.reservation||r.count).sort((a,b)=>a.past-b.past||(a.past?-1:1)*a.date.localeCompare(b.date));
  if(!rounds.length){u.reset();return}
  if(owner.id!==lastOwner){dateInView='';lastOwner=owner.id}
  const r=rounds.find(x=>x.date===dateInView)||rounds[0];
  const date=dateInView=r.date,session=state.dates.find(d=>d.date===date);
  const panel=!!r.panelOnly,assigned=auctionItems(date).filter(it=>(it.auctionKind==='event')===panel)
   .sort((a,b)=>String(a.displayNumber).localeCompare(String(b.displayNumber),'en',{numeric:true}));
  const reservation=state.reservations.find(r=>r.date===date&&r.status==='confirmed');
  const nameOf=x=>{
    if(/대자랑|대\s*자랑/.test(x.region))return '전국크레대자랑';
    return '전국크레자랑'+(x.date>='2027-01-04'&&x.date<='2027-01-18'?' 시즌4':'')+' '+(x.region||'')+(x.allRegions||/편$/.test(x.region)?'':'편');
  };
  const img=x=>x?.thumbnailUrl||x?.url||'';
  let free=-1;
  const rows=panel?panelEntries(date):reservation?.entries.slice(0,entryLimit(reservation))||[];
  const items=assigned.length?assigned.map(x=>({
   ...x.traits,sex:gender[x.traits?.sex],hatch:x.traits?.hatchDate,code:x.displayNumber,
   note:x.correction?.note,image:img(x.media?.[0]),extra:x.parents?.map(p=>p.name).join(' '),lot:x
  })):rows.map((x,i)=>{
   const key=x?.id||reservation?.entryIds[i],draft=api.recovery[key],b=draft||x;
   if(!b||!panel&&!b.sex&&!b.note&&!b.weight&&!b.photoIds?.length&&!b.hatchDate&&
       !Object.keys(formRoles).some(s=>b[s+'Id']||b.parents?.[s]?.name?.trim()||b.parents?.[s]?.photoId)&&(!b.status||b.status==='draft')){if(free===-1)free=i;return null}
   return {sex:gender[b.sex],weight:b.weight,hatch:b.hatchDate,morph:b.morph,note:b.note,
    status:draft?'draft':b.status,image:b.photoIds?.length?img(api.photo(b.photoIds[0])):'',
    extra:Object.keys(formRoles).map(s=>b.parents?.[s]?.name||state.entryState.parents?.find(p=>p.id===b[s+'Id'])?.name).filter(Boolean).join(' '),position:i};
  }).filter(Boolean);
  const open=!r.past&&!assigned.length&&intakeOpen()&&registrationOpen({date,session,participationBlocked:reservation?.participationBlocked});
  const canAdd=open&&(panel?r.canStart&&rows.length<(session.panelLimit??100):(reservation?free>=0:r.canStart));
  const extraPanel=!panel&&(session.panelAssigned||panelEntries(date).length||auctionItems(date).some(i=>i.auctionKind==='event'));
  const controls=[
    !assigned.length&&rows.length?row('all','list',panel?'패널 개체 전체 보기':r.past?'전체 내역':'한 번에 입력하기'):'',
    extraPanel?row('panel','plus','패널 개체'):'',
    row('calendar','cal','방송 일정과 발송 안내')
  ].join('');
  async function action(cmd){
   const [type,k]=cmd.split(':');
   if(type==='dock'){
    if(k==='dates')return u.sheet('출품할 방송',rounds.map((x,i)=>row('date:'+i,'cal',nameOf(x),day(x.date),x===r?ic('tick',20):chevron)).join('')+row('work','store','내 방송 전체'));
    if(k==='list')return;
    if(k==='me')return $('nav-profile')?.click();
    if(k==='jobs')return location.assign('/vendor-access.html');
    if(k==='sales'||k==='chat')return location.assign($('nav-settlement').href+(k==='chat'?'#chat':''));
   }
   if(type==='work')return $('channel-picker')?.click();
   if(type==='date'){u.closeSheet();if(rounds[k]){dateInView=rounds[k].date;show(api)}return}
   if(cmd==='calendar'){
    u.putBack();u.sheet('방송 일정과 발송 안내','<slot name="calendar"></slot>');
    u.slot($('calendar-content'),'calendar');
    return;
   }
   if(cmd==='add'&&canAdd){
    if(panel)return api.addPanelEntry(date);
    if(!reservation)return api.startRegistration(date);
    return api.openDate(date,free);
   }
   if(cmd==='panel')return !panelEntries(date).length&&!auctionItems(date).some(i=>i.auctionKind==='event')?api.addPanelEntry(date):api.openPanels(date);
   if(cmd==='all')return panel?api.openPanels(date):api.openDate(date);
   if(type==='lot'){
    const item=items[k];if(!item)return;
    if(item.lot)return api.openAssigned(date,item.lot);
    if(panel)api.openPanels(date);else api.openDate(date,item.position);
   }
  }
  entries.show({scope:owner.id,name:owner.name,logo:owner.logoUrl,items,event:{name:nameOf(r),id:'national-cre',date,ended:r.past},
    panel,booked:assigned.length>0,add:canAdd,action,controls:'<section class="surface">'+controls+'</section>'});
 }
 function formatForm(sheet){
  for(const container of sheet.querySelectorAll('#entry-step-form .entry-step-scroll,[data-bulk-row]')){
   const find=s=>container.querySelector(s);
   const ta=find('textarea[data-entry-note]'),animal=find('[data-photo-kind="animal"]'),radios=find('.sex-options');
   const sex=find('select[name^="sex-"]'),weight=find('input[name^="weight"]'),hatch=find('input[name^="hatchDate"]');
   const parents=Object.keys(formRoles).map(role=>find('[data-photo-kind="'+role+'"]'));
   if(!ta||!animal||!weight||!hatch||(!radios&&!sex)||parents.some(el=>!el)||find('.od-compact'))continue;
   const compact=document.createElement('div');
   compact.className='od-compact';
   compact.innerHTML='<section class="od-body"><div class="od-write"><label class="edit-field edit-note"><span>비고</span></label></div><div class="od-measure"></div></section>'+
      '<details class="od-family"><summary>부모·동배 사진<span>선택</span>'+ic('down',18)+'</summary><div class="od-roles"></div></details>';
   const extra=find('.bulk-details'),hint=find('.entry-note-hint'),counter=find('.entry-note-counter'),access=find('.photo-access');
   const write=compact.querySelector('.od-write'),note=write.querySelector('label'),family=compact.querySelector('details'),roles=family.querySelector('.od-roles');
   (radios||sex.closest('label')).before(compact);
   write.prepend(animal);
   const oldLabel=ta.closest('label');
   ta.placeholder='모프와 특징을 적어 주세요\n예) 릴리화이트\n헷 아잔틱 100%';
   if(counter)note.firstChild.append(counter);
   note.append(ta);
   oldLabel.remove();
   if(hint)write.after(hint);
   let value=sex;
   weight.placeholder='예) 28';
   const trigger=animal.querySelector('.entry-photo-trigger span');if(trigger&&!weight.readOnly)trigger.textContent='사진 추가';
   if(radios){
    const selected=radios.querySelector(':checked')?.value||'';
    value=document.createElement('select');value.name='sex';value.required=true;value.disabled=radios.disabled;
    value.add(new Option('선택',''));
    for(const [v,name] of Object.entries(gender))value.add(new Option(name,v));
    value.value=selected;radios.remove();
   }
   const measure=compact.querySelector('.od-measure');
   for(const [input,name] of [[value,'성별'],[weight,'체중(g)'],[hatch,'해칭일']]){
    const old=input.closest('label'),label=document.createElement('label');
    label.className='edit-field';label.append(Object.assign(document.createElement('span'),{textContent:name}),input);
    measure.append(label);old?.remove();
   }
   let current=parents.findIndex(p=>p.querySelector('img')||p.querySelector('input[type=text]')?.value);if(current<0)current=0;
   const names=Object.keys(formRoles);
   const update=()=>{
    let count=0;
    parents.forEach((part,i)=>{
     part.hidden=i!==current;
     const active=!!(part.querySelector('img')||part.querySelector('input[type=text]')?.value?.trim());
     const key=roles.children[i];key.setAttribute('aria-pressed',String(i===current));key.classList.toggle('od-has-data',active);
     count+=active?1:0;
    });
    family.querySelector('summary span').textContent=count?count+'개':'선택';
    if(access){
     access.hidden=current>1;
     for(const check of access.querySelectorAll('[data-photo-access]'))check.closest('label').hidden=check.dataset.photoAccess!==names[current];
    }
   };
   parents.forEach((part,i)=>{
    const button=document.createElement('button');button.type='button';button.textContent=formRoles[names[i]];
    button.dataset.kin=names[i];button.onclick=()=>{current=i;update()};roles.append(button);family.append(part);
   });
   if(access)family.append(access);
   family.addEventListener('input',update);update();
   for(const node of [extra,find('.step-basics'),find('.parent-photo-fields')])node?.remove();
  }
 }
 function showRole(sheet,role,index){
  if(!Object.hasOwn(formRoles,role))return;
  const part=Number.isInteger(index)?sheet.querySelector('[data-bulk-row="'+index+'"]'):sheet;
  const detail=part?.querySelector('.od-family');
  if(!detail)return;
  detail.open=true;
  const button=detail.querySelector('[data-kin="'+role+'"]');if(button)button.onclick();
 }
 window.OngNational={show,formatForm,showRole};
})();
