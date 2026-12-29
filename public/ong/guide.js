'use strict';
// Preserve the form owners' validation, consent scopes and optimistic revision checks.
// Only the presentation lives here. Nothing is cached across vendors or buyers.
(function(scope){
 const u=scope.OngMobile;
 if(!u)return;
 const {e,ic,btn,icon,cta,cell,map,chevron,stageArt,frameNav,logo}=u;
 const openGuides=new WeakMap();
 // A paused editor lives only in this document. Returning must first re-read
 // the authorized model. Never persist fields, ink or disclosure decisions.
 let suspended,expiry;
 const lifetime=15*60*1000;
 function clearPause(key){
   if(!suspended||key&&suspended.key!==key)return;
   clearTimeout(expiry);
   suspended=undefined;
 }
 function hold(key,version,step,restore){
   clearPause();
   if(!key||!version)return;
   suspended={key,version,step,restore,until:Date.now()+lifetime};
   expiry=setTimeout(()=>{
     if(suspended?.key!==key)return;
     clearPause(key);
     u.state?.()?.guideExpired?.(key);
   },lifetime);
 }
 function paused(key){
   if(suspended&&Date.now()>=suspended.until)clearPause();
   return key&&suspended?.key===key?suspended.step:'';
 }
 function take(key,version){
   const resume=paused(key)&&suspended.version===version?suspended.restore:null;
   clearPause();
   return resume;
 }
 scope.addEventListener?.('pagehide',()=>clearPause());
 const cues={permit:['영업허가 여부','shop'],identity:['양도인 정보','identity'],street:['신고 주소','street'],
   review:['입력 내용 확인','review'],report:['양도인 정보 수정','identity'],contact:['업체 연락처','identity'],
   bank:['입금 계좌','bank'],bankReview:['입금 계좌 확인','inspect'],instagram:['홍보 정보','instagram'],logo:['업체 로고','album']};
 function cue(step,shop=true){
   const [title,art]=cues[step]||cues.identity;
   return {title:shop?title:title.replace('양도인','양수인'),art};
 }
 const phoneView=value=>scope.CreoContactNumber.format(value)||value||'';
 const fullAddress=d=>[d.address.trim(),d.detail.trim()].filter(Boolean).join(' ');
 const roleName=(shop)=>shop?'양도인 정보':'양수인 정보';
 function release(dialog){openGuides.get(dialog)?.stop()}
 function meter(at,total,label='정보 입력 단계'){
   if(total<2)return '';
   const dots=Array.from({length:total},(_,i)=>'<i class="'+(i<at?'filled':'')+'"></i>').join('');
   return '<div class="guide-meter" role="progressbar" aria-label="'+e(label)+'" aria-valuenow="'+at+'" aria-valuemin="0" aria-valuemax="'+total+
     '" aria-valuetext="'+total+'단계 중 '+at+'단계">'+dots+'</div>';
 }
 function mount(dialog,{model,scopeKey,following=0,shop=false,auto=false,registerInk,edit=()=>{},isBusy,form,complete,saveButton,problem}){
   if(!form||!dialog.open||!u.state())return;
   release(dialog);
   const panel=document.createElement('div');
   panel.dataset.ongGuide='';
   const root=panel.attachShadow({mode:'open'});
   const app=document.createElement('div');
   const $=sel=>root.querySelector(sel);
   const prior=dialog.querySelector.bind(dialog);
   const n=key=>form.elements.namedItem(key);
   const value=key=>n(key)?.value||'';
   const capture=new AbortController(),options={signal:capture.signal};
   root.addEventListener('load',event=>{if(event.target instanceof HTMLImageElement)event.target.dataset.loaded=''}, {capture:true,...options});
   root.addEventListener('error',event=>{if(event.target instanceof HTMLImageElement&&!scope.OngSymbols.retryStill(event.target))event.target.hidden=true}, {capture:true,...options});
   const contact=model.registeredProfile||{};
   const name=shop?contact.name||u.state().name||'업체':'양수인 정보';
   const side=shop?'shop':'buyer';
   const d={status:!shop?'':value('permitStatus')==='held'?'yes':value('permitStatus')==='none'?'no':'',
      name:value('name'),phone:value('phone'),address:value('address'),permit:value('permitNumber'),detail:'',
      remember:!!n('remember')?.checked,all:!!n('all')?.checked};
   const g={side,data:d,steps:[...(shop?['permit']:[]),'identity','street','review'],index:0,
     savedPhone:contact.phone,street:contact.address,editing:!auto,withNav:!!u.el('.frame-nav'),busy:false,
     quick:!!complete&&!!d.name&&!!d.phone&&!!d.address&&(!shop||!!d.status)};
   const version=model.revision==null?'':JSON.stringify([model.revision,shop?model.registrationVersion:model.sharingVersion,
     model.inquirySettings?.directoryRevision,!!model.canSign,!!model.clabPreset,!!complete]);
   const canPause=!!(scopeKey&&version&&!complete);
   const resume=canPause?take(scopeKey,version):null;
   let pausedHere=false;
   // Earlier approvals can still have a changed address or telephone.
   // Review the saved permit choice, don't ask for it a second time.
   if(!complete&&shop&&d.status)g.index=g.steps.indexOf('identity');
   if(g.quick){g.index=g.steps.length-1;g.quickReview=true}
   let active=true,syncing=false,manual=false;
   let picker;
   const cleanup=()=>{
     if(!active)return;
     if(picker){picker.close();picker.remove();picker=null}
     active=false;observer.disconnect();capture.abort();panel.remove();
     delete dialog.dataset.onboard;dialog.removeAttribute('data-fullscreen');
     openGuides.delete(dialog);
   };
   const observer=new MutationObserver(()=>reflect());
   openGuides.set(dialog,{stop:cleanup,pause});
   dialog.addEventListener('close',cleanup,{once:true,...options});
   panel.hidden=true;dialog.append(panel);
   app.className='ong-root soft-ui ong-body';app.lang='ko';app.innerHTML='<main id="journey"></main>';
   root.append(app);
   const ready=u.applyStyles(root,['/ong-signature.css?v='+u.version]);
   function warn(message,k){
     const error=$('#guide-error');if(!error)return;
     error.textContent=message||'';
     if(message){
       const el=k&&$('#setup-'+k);
       if(el){el.setAttribute('aria-invalid','true');el.focus({preventScroll:true})}
       error.scrollIntoView({block:'nearest'});
     }
   }
   function reflectReuse(){
     const b=$('[data-cmd="guide:reuse:phone"]');
     if(b)b.hidden=String(g.savedPhone||'').replace(/\D/g,'')===d.phone.replace(/\D/g,'');
   }
   function reflect(){
     if(!active||panel.hidden)return;
     reflectReuse();
     const busy=isBusy(),next=$('[data-cmd="guide:next"]'),review=current()==='review';
     if(next){
       next.disabled=busy;
       if(review)next.textContent=busy?'저장 중…':shop&&saveButton.disabled?'완료':shop?saveButton.textContent:'제공에 동의하고 저장';
     }
     for(const b of root.querySelectorAll('[data-cmd]:not([data-cmd="guide:next"]),[data-onfield],[data-inquiry-choice]'))b.disabled=busy||b.dataset.cmd==='guide:forget'&&prior('[data-forget]')?.disabled;
     if(!problem.hidden&&problem.textContent){
       const reload=prior('[data-refresh]:not([hidden])')||problem.querySelector('button');
       warn(problem.firstChild?.textContent||problem.textContent);
       if(reload)$('#guide-error').insertAdjacentHTML('beforeend',btn('guide:recover',e(reload.textContent),'guide-use'));
     }
   }
   function current(){return g.reportEdit?'report':g.steps[g.index]}
   function copyReport(source){
     d.partyName=source?d.name:value('partyName');
     d.partyPhone=source?d.phone:value('partyPhone');
     d.partyAddress=source?fullAddress(d):value('partyAddress');
     d.partyDetail='';
   }
   const reportAddress=()=>[d.partyAddress.trim(),d.partyDetail.trim()].filter(Boolean).join(' ');
   function write(k,v){
     const input=n(k);if(!input||input.value===v)return;
     syncing=true;input.value=v;input.dispatchEvent(new Event('input',{bubbles:true}));syncing=false;
   }
   function sync(){
     if(g.reportEdit)return;
     write('name',d.name.trim());write('phone',d.phone.trim());
     if(shop&&d.status==='yes')write('permitNumber',d.permit.trim());
     write('address',fullAddress(d));
     for(const k of ['all','remember'])if(n(k)&&n(k).checked!==d[k]){
       n(k).checked=d[k];n(k).dispatchEvent(new Event('change',{bubbles:true}));
     }
   }
   function setMode(v){
     const previous=d.status;
     d.status=v;
     const radio=prior('[name=permitStatus][value='+(v==='yes'?'held':'none')+']');
     radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));
     if(previous===v)return;
     d.name=value('name');d.phone=value('phone');d.address=value('address');d.detail='';
     if(previous&&v==='yes'){g.beforeEdit=false;g.quickReview=false}
   }
   function pause(){
     if(!active||!dialog.open||isBusy()||!canPause||pausedHere)return false;
     // Keep the unfinished text in the live editing session only. A new
     // document resumes from confirmed server data, never a device-wide flag.
     const step=current();
     if(step==='permit'&&!d.status)return false;
     const {all,remember,...text}=d;
     const reporting=shop&&d.status==='yes'?['partyName','partyPhone','partyAddress'].map(k=>[k,value(k)]):[];
     const choice=value('inquiryChoice'),custom=choice==='custom'?value('customInquiry'):'';
     const context={index:g.index,beforeEdit:g.beforeEdit,reportEdit:g.reportEdit,manual};
     hold(scopeKey,version,step,apply=>apply(text,reporting,choice,custom,context));
     pausedHere=true;
     return true;
   }
   function continueEditing(){
     if(!canPause||!resume)return;
     resume((text,reporting,choice,custom,context)=>{
       if(shop&&text.status)setMode(text.status);
       Object.assign(d,text);
       sync();
       for(const [key,v] of reporting)write(key,v);
       const select=n('inquiryChoice');
       if(choice&&model.inquirySettings&&select&&Array.from(select.options).some(o=>o.value===choice)){
         select.value=choice;select.dispatchEvent(new Event('change',{bubbles:true}));
         if(choice==='custom')write('customInquiry',custom);
       }
       g.index=context.index;g.beforeEdit=context.beforeEdit;g.reportEdit=context.reportEdit;manual=context.manual;
     });
   }
   function validate(step){
     if(step==='permit'&&!d.status)return ['허가 여부를 선택해 주세요.'];
     if(step==='report'){
       if(!d.partyName.trim()||d.partyName.trim().length>30)return ['상호 또는 성명을 입력해 주세요.','partyName'];
       if(!scope.CreoContactNumber.valid(d.partyPhone))return ['지역번호를 포함한 연락처를 확인해 주세요.','partyPhone'];
       if(!d.partyAddress.trim())return ['주소를 입력해 주세요.','partyAddress'];
       if(reportAddress().length>100)return ['주소를 100자 이내로 입력해 주세요.','partyDetail'];
     }
     if(step==='identity'){
       if(!d.name.trim()||d.name.trim().length>30)return ['성명 또는 상호를 30자 이내로 입력해 주세요.','name'];
       if(shop&&d.status==='yes'&&(!d.permit.trim()||n('permitNumber')?.validationMessage))return ['허가증에 적힌 영업허가번호를 확인해 주세요.','permit'];
       if(!scope.CreoContactNumber.valid(d.phone))return ['지역번호를 포함한 연락처를 확인해 주세요.','phone'];
     }
     if(step==='street'){
       if(!d.address.trim())return ['주소를 검색해 주세요.','address'];
       if(fullAddress(d).length>100)return ['주소를 100자 이내로 입력해 주세요.','detail'];
     }
   }
   function next(){
     if(g.reportEdit){
       const invalid=validate('report');
       if(invalid){warn(...invalid);return}
       write('partyName',d.partyName.trim());write('partyPhone',d.partyPhone.trim());write('partyAddress',reportAddress());
       g.reportEdit=g.beforeEdit=false;draw();return;
     }
     sync();
     const review=current()==='review';
     for(const step of review?g.steps:[current()]){
       const invalid=validate(step);if(!invalid)continue;
       if(current()!==step){g.index=g.steps.indexOf(step);g.beforeEdit=review;draw()}
       warn(...invalid);return;
     }
     if(review){
       if(shop&&value('inquiryChoice')==='custom'&&!scope.CreoContactNumber.valid(value('customInquiry'))){
         openInquiry();return;
       }
       if(shop&&saveButton.disabled){prior('[data-close]').click();return}
       if(!form.checkValidity()){warn('입력한 정보를 확인해 주세요.');return}
       warn('');saveButton.click();reflect();return;
     }
     g.index=g.beforeEdit?g.steps.length-1:g.index+1;g.beforeEdit=false;draw();
   }
   function disclosure(){
     const list=shop?[]:[...prior('[data-recipients]').querySelectorAll('li b')].map(b=>b.textContent);
     const to=shop?'정보 제공 및 보관 안내':(e(list[0])+(list.length>1?' 외 '+(list.length-1)+'곳':'')+'에 제공하는 정보');
     const terms=shop?prior('.vtp-provision details').innerHTML.replace(/<summary.*?<\/summary>/,''):
          '<p>'+list.map(e).join(', ')+'</p><p>'+e(prior('.tfr-agree p').textContent)+'</p>';
     const previous=prior('.vtp-change:not([hidden])');
     return '<details class="guide-terms"><summary>'+to+ic('down',18)+'</summary>'+terms+
       (previous?'<p>'+e(previous.textContent)+'</p>':'')+'</details>';
   }
   function inquirySummary(choice){
     const current=choice.selectedOptions[0];
     const number=choice.value==='custom'?phoneView(value('customInquiry')):current?.dataset.phone;
     return u.spot('phone')+'<span><small>낙찰자 문의 전화</small><strong>'+
       e(number||current?.dataset.label||'선택')+'</strong></span><span class="guide-change">변경'+chevron+'</span>';
   }
   function openInquiry(){
     const choice=n('inquiryChoice'),button=$('[data-inquiry-choice]');
     if(!shop||!model.inquirySettings||!choice||!button||isBusy()||picker)return;
     const rows=Array.from(choice.options,o=>({value:o.value,label:o.dataset.label,phone:o.dataset.phone}));
     const sheet=document.createElement('dialog');
     sheet.className='od-inquiry-dialog';
     sheet.setAttribute('aria-labelledby','od-inquiry-title');
     sheet.innerHTML='<header><h2 id="od-inquiry-title">낙찰자 문의 전화</h2>'+
       '<button type="button" aria-label="닫기">'+ic('x',21,2.3)+'</button></header>'+
       '<form class="od-inquiry-form"><div data-routes></div><div class="actions"><button type="submit" class="primary">확인</button></div></form>';
     const selection=scope.CreoVendorTransferProfile.inquiryPicker(sheet.querySelector('[data-routes]'),rows,choice.value,value('customInquiry'),'guide');
     sheet.querySelector('header button').onclick=()=>sheet.close();
     sheet.onclick=event=>{
       if(event.target!==sheet)return;
       const rect=sheet.getBoundingClientRect();
       if(event.clientY<rect.top||event.clientX<rect.left||event.clientX>rect.right)sheet.close();
     };
     sheet.onclose=()=>{sheet.remove();if(picker===sheet)picker=null};
     sheet.querySelector('form').onsubmit=event=>{
       event.preventDefault();
       if(!active||!dialog.open||isBusy()||!button.isConnected){sheet.close();return}
       const {route,phone}=selection();
       choice.value=route;
       choice.dispatchEvent(new Event('change',{bubbles:true}));
       if(route==='custom')write('customInquiry',phone);
       button.innerHTML=inquirySummary(choice);
       warn('');reflect();sheet.close();
     };
     document.body.append(sheet);
     picker=sheet;
     sheet.querySelector('input:checked')?.setAttribute('autofocus','');
     sheet.showModal();
   }
 function setupSummary(s,g){
   const d=g.data,buyer=g.side==='buyer',held=d.status==='yes',collect=g.steps.includes('street');
   const edit=(step,label,value)=>g.steps.includes(step)?btn('guide:edit:'+step,
       '<span>'+label+'</span><strong>'+e(value)+'</strong>'+chevron,'guide-value',
       'aria-label="'+label+' '+e(value)+' 수정"'):'';
   const info=edit('permit','영업허가',held?d.permit:'해당 없음')+
     edit('identity',buyer?'양수인':held?'상호':'상호 또는 성명',d.name)+
     edit('identity',buyer?'연락처':held?'허가증 전화':'신고 연락처',phoneView(d.phone))+
     edit('street',held?'영업장 주소':'신고 주소',fullAddress(d));
   let report='';
   if(held&&n('partyName')){
     const changes=[value('partyName')!==d.name.trim()?value('partyName'):'',
       phoneView(value('partyPhone'))!==phoneView(d.phone)?phoneView(value('partyPhone')):'',
       value('partyAddress')!==fullAddress(d)?value('partyAddress'):''].filter(Boolean);
     report=btn('guide:edit:report','<span>양도인 정보</span><strong>'+
       (changes.length?changes.map(v=>e(v)).join('<br>'):'허가 정보와 같음')+'</strong>'+chevron,'guide-value guide-report');
   }
   const choice=shop&&model.inquirySettings&&n('inquiryChoice');
   const inquiry=choice?'<button type="button" class="guide-inquiry" aria-haspopup="dialog" data-inquiry-choice>'+
     inquirySummary(choice)+'</button>':'';
   const remember=buyer?`<label class="guide-remember"><input data-onfield="remember" type="checkbox" ${d.remember?'checked':''}><span>다음 경매에도 자동 입력<small>마지막 사용 후 1년간</small></span></label>`:'';
   const all=n('all')?'<label class="guide-remember"><input data-onfield="all" type="checkbox" '+(d.all?'checked':'')+'><span>이미 등록한 건도 함께 수정</span></label>':'';
   const sign=collect&&scope.OngSign&&(buyer||model.canSign)?scope.OngSign.markup(buyer?'buyer':'vendor'):'';
   const manage=shop?prior('[data-manage]:not([hidden])'):prior('.tfr-manage');
   const forget=manage?'<details class="guide-terms guide-forget"><summary>자동 입력 관리'+ic('down',18)+'</summary><p>'+e(manage.querySelector('p')?.textContent)+'</p>'+
       btn('guide:forget','자동 입력 정보 삭제','guide-use',prior('[data-forget]')?.disabled?'disabled':'')+'</details>':'';
   const agreement=shop?sign+disclosure():disclosure()+remember+sign;
   return '<div class="guide-check">'+info+report+'</div>'+inquiry+all+agreement+forget;
 }
 function addressButton(kind,d,label='기본 주소'){
   const value=d.address?'<strong>'+e(d.address)+'</strong>':'<strong>주소 검색</strong>';
   const postal=d.zonecode?'<span>'+e(d.zonecode)+'</span>':'';
   return '<div class="address-field"><span>'+e(label)+'</span>'+
     btn(kind==='setup'?'guide:address':'business-address',ic('search',21)+'<span>'+postal+value+'</span>'+
       (d.address?'<span class="replace-address">변경</span>':chevron),'address-select',
       'id="'+kind+'-address" aria-haspopup="dialog" aria-label="'+e(label)+' 검색'+(d.address?', '+e(d.address)+' 변경':'')+'"')+'</div>';
 }
 function guideBody(s,g,step){
   const d=g.data,shop=g.side==='shop',held=d.status==='yes';
   const field=(k,title,hint,max,extra='')=>`<label for="setup-${k}" class="guide-field">
     <span>${title}</span><input id="setup-${k}" value="${e(d[k])}" data-onfield="${k}" maxlength="${max}" autocomplete="off" placeholder="${hint}" ${extra}></label>`;
   const phone=(k,label)=>field(k,label,'010-0000-0000',13,'type="tel" inputmode="tel"');
   const reuse=(k,t)=>btn('guide:reuse:'+k,ic('tick',17,2.35)+t,'guide-use');
   const intro=(title,caption='')=>'<h1 tabindex="-1" id="setup-title">'+title+'</h1>'+(caption?'<p class="guide-sub">'+caption+'</p>':'');
   const scene=(img,title,body,action='다음',caption='')=>({img,heading:intro(title,caption),body,action});
   if(step==='permit'){
     const option=(key,label,symbol)=>btn('guide:permit:'+key,(symbol==='license'?u.spot('license'):'<span class="od-minus">'+ic('minus',19,2.6)+'</span>')+'<strong>'+label+'</strong>'+
       (d.status===key?ic('tick',22,2.5):chevron),'guide-choice','aria-pressed="'+(d.status===key)+'"');
     return scene('shop','양도인 정보 '+(g.quick?'수정':'등록'),`
       <div class="guide-choices">${option('yes','보유하고 있어요','license')}${option('no','허가 해당사항 없음','minus')}</div>`,'','야생동물 영업허가가 있으신가요?');
   }
   if(step==='report'){
     const address=manual?field('partyAddress','신고 주소','도로명과 건물 번호',100):
       addressButton('setup',{address:d.partyAddress},'신고 주소')+'<input id="report-target" hidden>';
     return scene('identity','양도인 정보 수정',
       reuse('permit','허가 정보와 같게')+field('partyName','상호 또는 성명','상호 또는 성명',30)+phone('partyPhone','신고용 연락처')+
       address+field('partyDetail','상세 주소 (선택)','동, 호수 등',60)+
       (manual?'':btn('guide:manual','주소 직접 입력','guide-use')),'확인','허가증 정보는 그대로 유지돼요.');
   }
   if(step==='identity'){
     const label=shop?held?'상호':'상호 또는 성명':'성명 또는 상호';
     return scene('identity',shop?held?'허가증 정보를 확인해 주세요':'양도인 정보를 입력해 주세요':d.name&&d.phone?'양수인 정보를 확인해 주세요':'양수인 정보를 입력해 주세요',
       field('name',label,shop?label:'실명 또는 상호',30)+(held?field('permit','영업허가번호','허가증에 적힌 번호',60):'')+
       (shop?'':model.reusableProfile?reuse('buyer','저장한 정보 불러오기'):'')+phone('phone',shop?held?'허가증 전화번호':'신고용 연락처':'전화번호')+(shop&&g.savedPhone?reuse('phone','업체 연락처 사용'):'')+(shop&&!held?permitNotice(true):''),
       '다음',shop?'':'개인은 실명, 업체는 상호를 입력해 주세요.');
   }
   if(step==='street'){
     const source=shop&&g.street?btn('guide:reuse:street',ic('store',20)+cell('등록된 매장 주소 사용',e(g.street))+chevron,'guide-source'):'';
     return scene('street',held?'영업장 주소를 선택해 주세요':shop?'양도인 주소를 선택해 주세요':'양수인 주소를 선택해 주세요',
       source+(manual?field('address','기본 주소','도로명과 건물 번호',100):addressButton('setup',d))+field('detail','상세 주소 (선택)','동, 호수 등',60)+(manual?'':btn('guide:manual','주소 직접 입력','guide-use')),
       '입력 내용 확인',shop?'':'수령지와 별도인 신고용 주소예요.');
   }
   return scene('review',g.quick?'저장한 정보가 맞나요?':'입력한 정보가 맞나요?',setupSummary(s,g),
       shop?saveButton.textContent:'제공에 동의하고 저장',
       shop&&d.status==='no'?'허가를 받으면 업체 정보에서 등록해 주세요.':'');
 }
 function guidePage(s){
   const g=s.guide,step=current(),shop=g.side==='shop',review=step==='review',permit=step==='permit';
   const {img,heading,body,action}=guideBody(s,g,step);
   const previous=!!g.beforeEdit||g.index>0&&!g.quickReview;
   const back=previous?icon('guide:back','back','이전 단계'):'';
   const skip=btn('guide:skip',canPause?'나중에':'닫기','guide-later');
   const label=shop?logo({name,logo:u.state()?.logo})+e(name):'양수인 정보';
   const progress=g.quickReview?'':meter(g.index+1,g.steps.length+(shop&&!complete?following:0));
   const labelAction=review||step==='report'?action:g.beforeEdit?'확인':g.steps[g.index+1]==='review'?'입력 내용 확인':'다음';
   const terms=review&&shop&&g.data.status==='yes'?prior('#vtp-terms').textContent:'';
   const notice=terms?'<p id="guide-public" class="guide-public">'+e(terms).replace('. ','.<br>')+'</p>':'';
   const foot=action?`<footer>${notice}${cta('guide:next',labelAction,g.busy)}</footer>`:'';
   return `<div class="workspace ${g.side}${g.withNav?' frame-sample':''}"><section class="pane guide-pane guide-${step}" data-step="${step}" aria-labelledby="setup-title">
      <div class="guide-bar">${back}<span>${label}</span>${skip}</div>${progress}
      <div tabindex="0" class="inside guide-scroll" data-scroll="guide">
       <div class="guide-content">
        <div class="guide-intro">${stageArt(img)}<div>${heading}</div></div>
        <div class="guide-fields">${body}</div>
        <p id="guide-error" role="alert"></p>
       </div>
      </div>${foot}${g.withNav?frameNav({zone:u.state()?.zone||'me'},{shop,profile:u.state()?.profile,todo:u.state()?.todo,messages:u.state()?.messages}):''}
   </section></div>`;
 }
   function draw(){
     if(!active)return;
     $('#journey').innerHTML=guidePage({guide:g});
     if($('#guide-public'))$('[data-cmd="guide:next"]').setAttribute('aria-describedby','guide-public');
     if($('[data-signature-field]'))registerInk(scope.OngSign.mount(root,model,{
       revision:model.revision,saved:model.hasSignature,change:()=>{edit();reflect()},
       valid:()=>active&&dialog.open&&!isBusy()&&form.isConnected
     }));
     $('.inside').scrollTop=0;
     $('#setup-title').focus({preventScroll:true});
     reflect();
   }
   function reuse(key){
     if(key==='permit'&&g.reportEdit){copyReport(true);draw();return}
     if(key==='buyer'){
       const v=model.reusableProfile;
       d.name=v.name||'';d.phone=phoneView(v.phone);d.address=v.address||'';d.detail='';
     }else{
       const field=key==='street'?'address':'phone';
       prior('[data-restore="'+field+'"]')?.click();
       d[field]=value(field);
       if(field==='address')d.detail='';
     }
     sync();draw();
   }
   function act(command){
     if(!active||!dialog.open||isBusy())return;
     const [group,action,key]=command.split(':');
     if(group==='dock'||action==='skip'){
       const tab=group==='dock'&&'.frame-nav [data-cmd="dock:'+action+'"]';
       prior('[data-close]').click();
       if(!dialog.open&&tab)setTimeout(()=>{
         if(!dialog.open&&!document.querySelector('dialog[open]'))u.el(tab)?.click();
       },0);
       return;
     }
     if(action==='next')return next();
     if(action==='permit'){setMode(key);return next()}
     if(action==='reuse')return reuse(key);
     if(action==='manual'){manual=true;draw();$(g.reportEdit?'#setup-partyAddress':'#setup-address').focus();return}
     if(action==='address'){
       if(!scope.CreoTransferAddress)return act('guide:manual');
       scope.CreoTransferAddress.open(g.reportEdit?$('#report-target'):n('address'));return;
     }
     if(action==='recover')return (prior('[data-refresh]:not([hidden])')||problem.querySelector('button'))?.click();
     if(action==='forget')return prior('[data-forget]')?.click();
     if(action==='back'){
       if(g.reportEdit){g.reportEdit=g.beforeEdit=false;manual=false;draw();return}
       g.index=g.beforeEdit?g.steps.length-1:Math.max(0,g.index-1);g.beforeEdit=false;
     }else if(action==='edit'){
       if(key==='report'&&shop&&d.status==='yes'){
         copyReport(false);g.reportEdit=g.beforeEdit=true;manual=false;draw();return;
       }
       g.beforeEdit=true;g.index=g.steps.indexOf(key);
     }else return;
     warn('');draw();
   }
   n('address').addEventListener('input',()=>{
     if(syncing||!active||current()!=='street')return;
     d.address=value('address').trim();d.detail='';manual=false;
     draw();setTimeout(()=>$('#setup-detail')?.focus(),10);
   },options);
   root.addEventListener('click',ev=>{
     if(ev.target.closest('[data-inquiry-choice]')){openInquiry();return}
     const target=ev.target.closest('[data-cmd]');
     if(!target||target.disabled)return;
     ev.preventDefault();act(target.dataset.cmd);
   });
   root.addEventListener('input',ev=>{
     if(g.reportEdit&&ev.target.id==='report-target'){
       d.partyAddress=ev.target.value.trim();d.partyDetail='';manual=false;draw();
       setTimeout(()=>$('#setup-partyDetail')?.focus(),10);return;
     }
     const el=ev.target,k=el.dataset.onfield;
     if(!k||ev.isComposing)return;
     d[k]=el.type==='checkbox'?el.checked:el.value;
     el.removeAttribute('aria-invalid');warn('');sync();
     if(k==='phone')reflectReuse();
     if(k==='all')draw();
   });
   root.addEventListener('compositionend',ev=>{if(ev.target.dataset.onfield)ev.target.dispatchEvent(new Event('input',{bubbles:true}))});
   root.addEventListener('keydown',ev=>{
     if(ev.key!=='Enter'||ev.isComposing||!ev.target.dataset.onfield||ev.target.type==='checkbox')return;
     ev.preventDefault();
     const fields=Array.from(root.querySelectorAll('.guide-field input'));
     const nextInput=fields[fields.indexOf(ev.target)+1];
     if(nextInput)nextInput.focus();
     else if(current()==='review')ev.target.blur();
     else act('guide:next');
   });
   ready.then(()=>{
     if(!active||!dialog.open||!form.isConnected)return cleanup();
     continueEditing();
     dialog.dataset.fullscreen='';dialog.dataset.onboard='';panel.hidden=false;
     observer.observe(problem,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
     observer.observe(saveButton,{childList:true,attributes:true,attributeFilter:['disabled']});
     observer.observe(prior('[data-close]'),{attributes:true,attributeFilter:['disabled']});
     draw();
   }).catch(cleanup);
 }
 function permitNotice(compact=false){
   const scope='파충류·양서류만 취급하는 경우';
   const rule='월평균 20마리 이상 판매하려면 허가가 필요해요.';
   const detail=`<p>50마리 이상 보유하면서 연 100마리 이상 판매하려는 경우도 해당해요. 다른 판매처의 수량도 함께 확인해 주세요.</p>
       <p>포유류나 조류도 취급하면 기준이 달라요.</p>
       <a href="https://www.law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&amp;lspttninfSeq=197377" rel="noopener noreferrer" target="_blank">야생생물법 시행령 제14조의4</a>`;
   if(compact)return `<aside class="permit-limit listing-limit" aria-label="야생동물 영업허가 기준">
     <details><summary><span>월평균 20마리부터 영업허가 필요</span>${ic('down',18)}</summary>
       <p>${scope}, ${rule}</p>${detail}
     </details>
   </aside>`;
   return `<aside class="permit-limit" aria-label="야생동물 영업허가 기준">
     <strong>${rule}</strong>
     <span>${scope}</span>
     <details><summary>다른 허가 기준 보기${ic('down',16)}</summary>${detail}</details>
   </aside>`;
 }
 scope.OngGuide={mount,release,meter,permitNotice,hold,take,paused,clearPause,cue,pause:dialog=>!!openGuides.get(dialog)?.pause()};
})(window);
