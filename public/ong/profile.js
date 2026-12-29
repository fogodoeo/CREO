'use strict';
// A shared vendor index for the Kakao portal and event links. Keep the original,
// authorized controls live. A section can never grant a capability by itself.
(function(scope){
 const u=scope.OngMobile;if(!u)return;
 const {btn,ic,icon,e,cell,frameLead,day,chevron,logo,row,dot,el}=u;
 const $=id=>document.getElementById(id);
 const title={instagram:'인스타그램',logo:'업체 로고',contact:'연락처',businessNo:'사업자등록번호',permit:'양도인 정보',bank:'입금 계좌',card:'카드 결제',
   address:'사업장 주소',staff:'직원 관리',more:'계정 관리',settings:'계좌와 연락처'};
 const glyph={contact:'phone',businessNo:'note',permit:'license',bank:'account',card:'card',staff:'person',address:'pin',more:'person'};
 const scene={logo:'shop',contact:'identity',bank:'bank',card:'bank',settings:'bank',more:'profile',staff:'identity'};
 const portalActions={contact:'edit-contact',bank:'edit-bank',businessNo:'edit-business-registration',address:'edit-address',inquiry:'edit-inquiry'};
 const end=value=>String(value||'').replace(/\D/g,'').slice(-4);
 const phoneDigits=s=>String(s||'').replace(/\D/g,'');
 function contactLabel(p,contact){
   if(p.inquiryPhoneMode==='shared')return '알림 번호 사용';
   if(phoneDigits(p.inquiryPhone)&&phoneDigits(p.inquiryPhone)===phoneDigits(contact))return '알림 번호와 같음';
   return phoneView(p.inquiryPhone)||'비공개';
 }
 function filingLabel(result,contact,inquiry){
   if(!result)return '다시 확인';
   if(!result.businessComplete||!result.phone)return '확인 필요';
   const phone=phoneDigits(result.phone);
   if(phone&&phone===phoneDigits(contact))return '알림 번호와 같음';
   if(phone&&phone===phoneDigits(inquiry))return '문의 번호와 같음';
   return phoneView(result.phone);
 }
 const phoneView=s=>scope.CreoContactNumber?.format(s)||s;
 function promotionLabel(fields){
   const both=fields.includes('logo')&&fields.includes('instagram');
   return both?'로고와 인스타그램':fields.includes('logo')?'업체 로고':'인스타그램';
 }
 function promotionArt(fields){
   return fields.includes('instagram')?'instagram':'album';
 }
 function promotionHint(fields,command,shop=''){
   if(!fields?.length)return '';
   const label=promotionLabel(fields);
   return btn(command,u.stageArt(promotionArt(fields),'row')+
     cell(e(label)+' 등록',shop?e(shop):'옹동2 홍보에 활용돼요')+chevron,'od-promotion-hint');
 }
 function index(o){
   const {node,portal=false,action,p,tools}=o;
   if(!node||!p)return false;
   const form=portal?node:node.querySelector('#profile-form');
   if(!form)return false;
   const name=p.name||o.name,owner=portal?p.role==='owner':p.role!=='staff';
   const permit=form.querySelector('[data-transfer-preferences],#edit-transfer-profile');
   const canLogo=owner&&!!form.querySelector('#logo-file,#profile-logo-file');
   const social=scope.OngInstagram,canSocial=!!(owner&&social&&o.saveInstagram);
   const canBusiness=!portal&&owner&&Object.hasOwn(p,'businessRegistrationNumber')&&!!o.saveBusiness;
   const contact=p.phone||$('profile-phone')?.value;
   const card=form.querySelector('#profile-card');
   const required=p.required||[];
   const setup=portal&&p.setupRequired&&owner;
   const account=!!(p.bankRegistered||p.bankAccount)&&!setupSteps(p).includes('bankReview');
   const accessLabel=()=>permit?.dataset.permitStatus==='login'?'로그인 필요':permit?.dataset.permitStatus==='unavailable'?'권한 확인':'';
   const filingDue=()=>!!(permit&&!['held','none'].includes(permit.dataset.permitStatus));
   const missing=()=>!!(filingDue()||required.length||owner&&(!contact||!account));
   let which='',reader;
   const picture=()=>portal?p.logoUrl:form.querySelector('#profile-logo-content img')?.getAttribute('src')||'';
   const paymentPause=()=>owner&&o.payKey&&scope.OngGuide?.paused(o.payKey)||'';
   function line(part,sub='',value='',enabled=true,missing=false){
     const graphic=u.spot(glyph[part]);
     const trail=missing?'<span class="pref-value required">'+dot()+'<span aria-hidden="true">등록 필요</span></span>':
       value?'<span class="pref-value">'+e(value)+'</span>':'';
     const body=graphic+cell(e(title[part]),e(sub))+trail;
     const control=enabled?btn('business:'+part,body+chevron,'row profile-option'):'<div class="row profile-option">'+body+'</div>';
     return '<div class="profile-line'+(missing?' profile-missing':'')+'">'+control+'</div>';
   }
   function promoFields(){
     if(!owner||filingDue()||setup||!contact||!account)return [];
     return (social?.promotionMissing?.({role:p.role,instagramId:p.instagramId,logoUrl:picture()})||[]).filter(k=>k==='logo'?canLogo:canSocial);
   }
   function brand(){
     const photo=picture(),ig=!!(canSocial||p.instagramId);
     const suggested=promoFields(),paused=paymentPause();
     const button=(cmd,content,write)=>write?btn('business:'+cmd,content,'profile-badge'+(suggested.includes(cmd)||paused===cmd?' can-add':'')):
       '<div class="profile-badge">'+content+'</div>';
     return '<div class="shop-brand">'+button('logo',(!photo&&canLogo?u.spot('photo'):logo({name,logo:photo},'business-logo'))+
       cell('업체 로고',paused==='logo'?'이어서 입력':photo?(canLogo?'변경':'등록됨'):canLogo?'사진 선택':'미등록'),canLogo)+
       (ig?button('instagram',u.spot('instagram')+cell('인스타그램',paused==='instagram'?'이어서 입력':p.instagramId?'@'+e(p.instagramId) :'아이디 입력'),canSocial):'')+'</div>';
   }
   function identity(){
     if(!permit)return '';
     if(accessLabel())return line('permit','',accessLabel());
     const value=permit.dataset.permitStatus,complete=value==='held'||value==='none';
     const retry=value==='retry',step=permit.dataset.permitStep;
     return line('permit',step?(scope.OngGuide?.cue(step)?.title||''):'',
       complete?'등록 완료':retry?'다시 확인':step?'이어서 입력':'',true,!complete&&!retry&&!step);
   }
   function moreSettings(){
     const number=p.businessRegistrationNumber;
     const pending=owner&&portal&&p.requests?.length||0;
     const details=(owner&&(portal||canBusiness)?line('businessNo','',number?'끝자리 '+end(number):'등록'):'')+
       (portal&&(owner||p.address)?line('address',p.address||'',p.address?'':'등록',owner):'')+
       (portal&&owner?line('staff','',pending?'승인 대기 '+pending+'명':''):'')+
       (portal&&!o.switchShop?line('more'):'');
     if(!details)return '';
     return '<details class="shop-more"><summary>추가 설정'+
       (pending?'<span class="pending-staff">직원 승인 '+pending+'건</span>':'')+ic('down',18)+
       '</summary><section class="surface profile-sheet">'+details+'</section></details>';
   }
   function profileHeading(){
     if(filingDue())return frameLead('업체정보',scope.OngGuide?.cue(permit.dataset.permitStep||'permit')?.art||'identity');
     const step=paymentPause();
     if(step)return frameLead('업체정보',scope.OngGuide.cue(step).art);
     const fields=promoFields();
     if(!fields.length)return frameLead('업체정보',!account&&owner?'bank':!contact&&owner?'identity':'shop');
     return frameLead('업체정보',promotionArt(fields),promotionLabel(fields)+(fields.includes('instagram')?'을':'를')+' 등록할까요?','','od-promo-title');
   }
   function body(){
     const isNew=required.includes('contact');
     const primary=setup?frameLead(isNew?'연락처를 등록해 주세요':'입금 계좌를 등록해 주세요',isNew?'identity':'bank'):
        profileHeading();
     if(setup)return '<div class="wrap business profile-setup">'+(isNew?primary:'<div id="setup-pending" hidden></div>')+'<slot name="native"></slot></div>';
     if(which)return '<div class="wrap business profile-detail">'+frameLead(title[which],scene[which]||'profile')+
       '<slot name="native"></slot></div>';
     const interrupted=paymentPause();
     const savedLater=interrupted==='instagram'||interrupted==='logo';
     const bankText=account?p.bankName||'등록됨':savedLater?'저장 전':interrupted==='bank'?'이어서 입력':'';
     const contactText=contact?phoneView(contact):interrupted==='contact'?'이어서 입력':interrupted?'저장 전':'';
     const bank=owner?line('bank','',bankText,true,!account&&!bankText):'';
     return '<div class="wrap business">'+primary+'<section class="surface profile-sheet" aria-label="업체정보">'+
       brand()+identity()+line('contact','',contactText,owner||!!permit,!contactText&&owner)+bank+
       (card?line('card','',card.checked?'사용':'미사용'):'')+'</section>'+
       moreSettings()+
       '<div hidden><slot name="native"></slot></div></div>';
   }
   function option(key,label,description,value,enabled=true){
     const content=cell(e(label),e(description))+'<span class="pref-value">'+e(value)+'</span>';
     return enabled?btn('change:'+key,content+chevron,'row profile-option'):
       '<div class="row profile-option">'+content+'</div>';
   }
   function contactSheet(){
     const inquiry=contactLabel(p,contact);
     u.sheet('연락처','<div class="shop-settings">'+
       option('contact',portal?'낙찰·예약 알림':'낙찰·결제 알림','',phoneView(contact)||'등록',owner)+
       (owner?option('inquiry','낙찰자 문의','',inquiry):'')+
       (permit?option('permit','양도 신고','',accessLabel()||'확인 중'):'')+
       '</div>');
     if(!permit||accessLabel())return;
     const field=el('#drawer [data-cmd="change:permit"] .pref-value');
     field.setAttribute('aria-live','polite');
     // Never block the two local actions while the approved contact loads.
     const show=result=>{
       if(!field.isConnected||field!==el('#drawer[open] [data-cmd="change:permit"] .pref-value'))return;
       field.textContent=filingLabel(result,contact,owner?p.inquiryPhone:'');
     };
     Promise.resolve(scope.CreoVendorTransferProfile?.contact?.(permit)).then(show,()=>show(null));
   }
   function change(k){
     u.closeSheet();
     if(k==='permit')return permit?.click();
     if(!owner)return;
     if(portal&&Object.hasOwn(portalActions,k))return $(portalActions[k])?.click();
     if(!portal&&(k==='contact'||k==='inquiry')){
       which='contact';draw();
       if(k==='inquiry')$('profile-separate')?.focus();
     }
   }
   function cardConfirm(){
     if(!card||card.dataset.ongCard)return;
     card.dataset.ongCard='on';
     card.addEventListener('change',()=>{
       if(card.checked)return;
       card.checked=true;
       u.sheet('카드 결제를 끌까요?', '<p class="muted">낙찰자는 계좌이체만 선택할 수 있어요. 카드 결제를 받지 않아 생기는 문제는 업체가 책임져요.</p>'+
         u.cta('sheet:close','카드 결제 유지')+btn('business:off','카드 결제 끄기','quietlink'));
     });
   }
   function socialEditor(){
     if(!canSocial)return;
     const saved=p.instagramId||'';
     u.sheet('인스타그램','<form class="od-social-change" novalidate>'+
       '<div class="ig-lead">'+u.stageArt('instagram','social')+'</div>'+social.field(saved)+
       u.cta('business:save-social','저장')+'</form>');
     const field=el('.od-social-change input');
     social.bind(field);
     field.form.onsubmit=event=>{event.preventDefault();u.invoke('business:save-social')};
   }
   async function saveSocial(){
     const input=el('.od-social-change input'),button=el('[data-cmd="business:save-social"]');
     if(!canSocial||!input||input.disabled)return;
     const previous=p.instagramId||'';
     let id;try{id=social.read(input).instagramId}catch{return}
     if(id===previous){u.closeSheet();return}
     const oldKey=u.state()?.key;
     input.disabled=button.disabled=true;button.textContent='저장 중…';
     try{
       const result=await o.saveInstagram(id,previous);
       if(result?.id&&p.id&&result.id!==p.id)throw Error('업체를 다시 확인해 주세요.');
       Object.assign(p,result);
       if(u.state()?.key!==oldKey||!node.isConnected)return;
       if(input.isConnected)u.closeSheet();
       draw();u.notify(id?'인스타그램을 저장했어요.':'인스타그램을 지웠어요.');
     }catch(error){
       if(!input.isConnected)return;
       input.disabled=button.disabled=false;button.textContent='저장';
       const problem=input.parentElement.querySelector('.field-error');
       problem.textContent=error.message;problem.hidden=false;
     }
   }
   function businessNumberEditor(){
     if(!canBusiness)return;
     const previous=p.businessRegistrationNumber||'',key=u.state()?.key;
     u.sheet('사업자등록번호','<form class="od-number-change" novalidate>'+
       '<label class="od-instagram"><input type="text" inputmode="numeric" aria-label="사업자등록번호" autocomplete="off" maxlength="12" placeholder="숫자 10자리" value="'+
       e(previous.replace(/^(\d{3})(\d{2})(\d{5})$/,'$1-$2-$3'))+'"><span class="field-error" role="alert" hidden></span></label>'+
       '<button type="submit" class="cta">저장</button></form>');
     const form=el('.od-number-change'),field=form.querySelector('input'),problem=form.querySelector('.field-error');
     field.focus();
     field.oninput=()=>{problem.hidden=true;field.removeAttribute('aria-invalid')};
     form.onsubmit=async event=>{
       event.preventDefault();
       if(field.disabled)return;
       const number=field.value.replace(/[\s-]/g,'');
       if(number===previous)return u.closeSheet();
       const button=form.querySelector('button');
       try{
         if(number&&!/^\d{10}$/.test(number))throw Error('사업자등록번호 10자리를 입력해 주세요.');
         field.disabled=button.disabled=true;button.textContent='저장 중…';
         const result=await o.saveBusiness(number,previous);
         if(!result||result.id!==p.id||result.businessRegistrationNumber!==number)throw Error('업체 정보를 다시 확인해 주세요.');
         if(!node.isConnected||u.state()?.key!==key)return;
         Object.assign(p,result);if(form.isConnected)u.closeSheet();
         draw();u.notify(number?'사업자등록번호를 저장했어요.':'사업자등록번호를 지웠어요.');
       }catch(err){
         if(!form.isConnected)return;
         field.disabled=button.disabled=false;button.textContent='저장';
         problem.textContent=err.message;problem.hidden=false;field.setAttribute('aria-invalid','true');field.focus();
       }
     };
   }
   function openPart(k){
     const paused=paymentPause();
     const waiting=paused===k||k==='bank'&&!account||k==='contact'&&!contact||k==='logo'&&paused==='instagram'&&!picture();
     if(paused&&waiting&&o.continueTab?.('entries',true))return;
     if(k==='contact')return owner&&!contact?change(k):contactSheet();
     if(k==='businessNo'&&!portal)return businessNumberEditor();
     if(k==='instagram')return socialEditor();
     if(k==='save-social')return saveSocial();
     if(k==='permit')return permit?.click();
     if(k==='off'){
       u.closeSheet();card.checked=false;
       card.dispatchEvent(new Event('input',{bubbles:true}));return;
     }
     if(portal&&portalActions[k])return $(portalActions[k])?.click();
     if(k==='logo'&&!picture()&&canLogo)return form.querySelector('#logo-file,#profile-logo-file')?.click();
     if(!Object.hasOwn(title,k)&&k!=='back')return;
     if(k==='back'&&o.back)return o.back(()=>{which='';draw()});
     which=k==='back'?'':k;draw();
   }
   function handle(cmd,b){
     if(cmd.startsWith('change:'))return change(cmd.split(':')[1]);
     if(cmd.startsWith('business:'))return openPart(cmd.split(':')[1]);
     if(cmd==='dock:me'&&which)return openPart('back');
     return action(cmd,b);
   }
   let bankOpen=false;
   function orderSetup(){
     if(!setup||!permit||permit.parentElement!==node)return;
     const due=filingDue(),step=permit.dataset.permitStep;
     // The native registration form remains authoritative. Do not interrupt
     // editing or focus a different field when a delayed check comes back.
     if(due){
       const title=accessLabel()?'양도인 정보 '+accessLabel():permit.dataset.permitStatus==='retry'?'양도인 정보 다시 확인':
          step?'양도인 정보 이어서 입력':'영업허가 여부와 양도인 정보 등록';
       permit.textContent=title;
       if(step){
         const next=document.createElement('small');
         next.textContent=scope.OngGuide.cue(step).title;
         permit.append(next);
       }
       permit.setAttribute('aria-label',title+(step?' '+scope.OngGuide.cue(step).title:''));
       if(node.firstElementChild!==permit)node.prepend(permit);
     }
     permit.hidden=!due;
     const bank=node.querySelector('#setup-bank-form');
     if(!bank)return;
     bank.advanceMeter?.(permit.dataset.permitFollowup==='yes');
     // After "나중에", offer one clear way back without making the account
     // editor compete for focus. Never cover a bank form already in use.
     const intro=el('#setup-pending');
     if(!intro||!bank.dataset.payStep)return;
     if(!bank.openLater){
       const option=document.createElement('div');
       bank.before(option);bank.openLater=option;
       u.island(option,'<section class="surface">'+row('open-bank','account','입금 계좌 등록')+'</section>',()=>{
         bankOpen=true;orderSetup();
         bank.querySelector('.od-pay-stage')?.focus({preventScroll:true});
       });
       bank.addEventListener('focusin',()=>{bankOpen=true});
       bank.addEventListener('input',()=>{bankOpen=true});
     }
     const fold=due&&!bankOpen&&(permit.dataset.permitDeferred==='yes'||permit.dataset.permitStatus==='retry');
     intro.hidden=bank.openLater.hidden=!fold;
     bank.hidden=fold;
     if(fold)intro.innerHTML=frameLead('업체정보 등록',scope.OngGuide?.cue(step||'permit').art||'shop');
   }
   function draw(){
     const key='business:'+(o.id||name)+':'+which;
     const header=which?icon('business:back','back','업체정보로 돌아가기'):tools||'';
     const due=missing();
     const refresh=()=>{
        if(u.state()?.key===key){u.profileStatus(missing());orderSetup()}
        if(!which&&!setup&&u.state()?.key===key){
          const old=el('.profile-sheet');
          if(!old)return;
          const temp=document.createElement('template');temp.innerHTML=body();
          const fresh=temp.content.querySelector('.profile-sheet');
          if(fresh&&old.innerHTML!==fresh.innerHTML)old.replaceWith(fresh);
          const hero=el('.business>.frame-lead'),next=temp.content.querySelector('.business>.frame-lead');
          if(hero&&next&&(hero.textContent!==next.textContent||hero.dataset.scene!==next.dataset.scene))hero.replaceWith(next);
          const avatar=el('.frame-user .logo'),url=picture();
          if(avatar&&url&&!avatar.querySelector('img'))avatar.outerHTML=logo({name,logo:url});
        }
     };
     const guideExpired=expired=>{
       if(expired===o.payKey)refresh();
       else if(permit?.dataset.permitStep)permit.dataset.permitStep='';
     };
     const ok=u.page({role:'shop',zone:'me',name,logo:picture(),switchShop:!!o.switchShop&&!setup&&!which,tools:header,key,body:body(),profile:due,todo:due?1:0,
        action:handle,guideExpired,dispose:()=>{reader?.disconnect();delete node.dataset.ongPart;delete node.dataset.ongScope}});
     if(!ok)return false;
     u.slot(node);node.dataset.ongPart=setup?'setup':which||'index';node.dataset.ongScope=portal?'portal':'event';
     if(setup&&!required.includes('contact'))firstPayment(node.querySelector('#setup-bank-form'),null,p);
     orderSetup();
     if(permit||canLogo){
       reader=new MutationObserver(refresh);
       if(permit)reader.observe(permit,{attributes:true,attributeFilter:['data-permit-status','data-permit-step','data-permit-followup','data-permit-deferred']});
       const image=form.querySelector('#profile-logo-content');if(image)reader.observe(image,{childList:true});
     }
     if(which==='staff'){const team=node.querySelector('.profile-more');if(team)team.open=true}
     if(!portal&&!form.dataset.ongBound){
       form.dataset.ongBound='yes';
       form.addEventListener('submit',()=>{
         if(form.querySelector('[aria-invalid=true]')){
           node.dataset.ongPart='settings';
           form.querySelector('[aria-invalid=true]').focus();
         }
       });
       cardConfirm();
     }
     return true;
   }
   return draw();
 }
 // A logo stays in this form until the user confirms. Drafts are never placed
 // in local storage or carried across companies, dialogs or work sessions.
 const drafts=new WeakMap();
 function logoPicker(form,refresh){
   const block=document.createElement('div');
   block.className='od-setup-logo';
   block.innerHTML='<label class="od-pick-logo"><input type="file" id="setup-logo-file" accept="image/jpeg,image/png,image/webp" aria-describedby="setup-logo-status">'+
     '<span class="od-logo-sample">'+ic('photo',23)+'<img alt="" hidden></span>'+
     '<span class="od-logo-name">업체 로고</span><strong>사진 선택</strong></label>'+
     '<button type="button" aria-label="선택한 로고 지우기" hidden>'+ic('x',19)+'</button>'+
     '<p id="setup-logo-status" role="status" hidden></p>';
   const input=block.querySelector('input'),preview=block.querySelector('img');
   const remove=block.querySelector('button'),status=block.querySelector('p'),label=block.querySelector('strong');
   let version=0;
   function reset(message=''){
     version++;
     drafts.delete(form);input.value='';
     preview.hidden=remove.hidden=true;preview.removeAttribute('src');
     label.textContent='사진 선택';status.hidden=!message;status.textContent=message;
     refresh();
   }
   remove.onclick=()=>{reset();input.focus()};
   input.onchange=()=>{
     const file=input.files?.[0];
     if(!file)return;
     reset();
     if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024)
       return reset('5MB 이하의 JPG, PNG, WebP 사진을 선택해 주세요.');
     const id=version,reader=new FileReader();
     const fail=()=>{if(version===id)reset('사진을 열 수 없어요. 다른 사진을 선택해 주세요.')};
     drafts.set(form,{pending:true});label.textContent='읽는 중';remove.hidden=false;refresh();
     reader.onerror=reader.onabort=fail;
     reader.onload=()=>{
       if(id!==version||!block.isConnected)return;
       const image=new Image();
       image.onerror=fail;
       image.onload=()=>{
         if(id!==version||!block.isConnected)return;
         drafts.set(form,{data:reader.result});preview.src=reader.result;
         preview.hidden=false;label.textContent='변경';status.hidden=true;refresh();
       };
       image.src=reader.result;
     };
     try{reader.readAsDataURL(file)}catch{fail()}
   };
   return block;
 }
 function selectedLogo(form){
   const draft=drafts.get(form);
   if(draft?.pending)throw Error('사진을 읽고 있어요. 잠시 후 저장해 주세요.');
   return draft?.data||'';
 }
 // Keep the existing revision-checked writes separate. Never send a stale
 // contact/bank draft again to retry an optional image upload.
 async function attachLogo(data,expected,saved,upload){
   if(!data)return;
   if(!expected||expected!==saved?.id||saved.role==='staff'||saved.logoUrl)
     throw Error('업체정보가 바뀌었어요. 등록된 로고를 확인해 주세요.');
   const revision=saved.directoryRevision??saved.revision;
   if(!Number.isInteger(revision))throw Error('업체정보를 새로 열어 주세요.');
   return upload(data,revision);
 }
 // The existing buttons still submit through the owner's original validator and revision.
 // A registered account is locked independently of the optional Instagram ID.
 function setupSteps(p){
   if(!p||p.role==='staff')return [];
   const present=v=>!!String(v||'').trim();
   const contact=/^0\d{8,10}$/.test(String(p.phone||'').replace(/[ -]/g,''));
   const values=['bankName','bankAccount','bankHolder'];
   const complete=values.every(k=>present(p[k]));
   if(p.bankRegistered&&!complete&&values.some(k=>Object.hasOwn(p,k)))return ['bankReview'];
   const bank=p.bankRegistered||complete;
   const missing=[...(!contact?['contact']:[]),...(!bank?['bank']:[])];
   if(!missing.length)return [];
   if(!present(p.instagramId))return [...missing,'instagram'];
   return present(p.logoUrl)?missing:[...missing,'logo'];
 }
 function autoPayment(p,{ready,open,editing,busy,occupied,seen,portal}){
   return !!(ready&&open&&!editing&&!busy&&!occupied&&!seen&&!portal&&setupSteps(p).length);
 }
 function paymentCount(p){
   if(p?.setupRequired&&p.required?.includes('contact'))return 1;
   const steps=setupSteps(p);
   return steps[0]==='bankReview'?0:steps.length;
 }
 function firstPayment(form,title,p={},scopeKey='',continued=false){
   if(!form||form.dataset.payStep||p.role==='staff')return;
   const portal=form.id==='setup-bank-form',dialog=form.closest('dialog');
   const button=portal?form.querySelector('button.primary'):$('profile-dialog-save');
   const names=portal?['setup-bank-name','setup-bank-account','setup-bank-holder']:['profile-bank','profile-account','profile-holder'];
   const inputs=names.map(k=>form.querySelector('#'+k));
   const phone=form.querySelector('#profile-phone'),social=form.querySelector('#profile-instagram');
   if(!button||inputs.some(n=>!n)||!portal&&!phone)return;
   const steps=setupSteps(p).filter(key=>key==='instagram'?!!social:key!=='contact'||!!phone);
   if(!steps.length)return;
   const fields=scope.OngInstagram?.promotionMissing?.(p)||[];
   const optional=step=>step==='instagram'||step==='logo';
   if(dialog&&steps[0]==='bankReview'){
     // An event link cannot replace even a partial existing account.
     const stage=document.createElement('div');
     dialog.dataset.payStep=form.dataset.payStep='bankReview';
     if(title)title.textContent=p.name||'업체 정보';
     form.prepend(stage);
     u.island(stage,'<div class="od-payment-intro">'+u.stageArt('inspect','first-setup')+
       '<div><h2>계좌 정보가 일부 빠져 있어요</h2><p>운영자에게 계좌 수정을 요청해 주세요.</p></div></div>');
     form.addEventListener('submit',ev=>{ev.preventDefault();ev.stopImmediatePropagation()},true);
     button.disabled=true;
     return;
   }
   const contact=form.querySelector('.vendor-contact-settings'),bankFields=portal?inputs.map(n=>n.closest('label')):[inputs[0].closest('.entry-section')];
   const verified=contact&&!steps.includes('contact');
   const finish=button.textContent;
   // The footer survives while the form is replaced on every opening.
   button.parentElement.querySelector('.od-pay-back')?.remove();
   const before=document.createElement('button');
   dialog?.addEventListener('close',()=>before.remove(),{once:true});
   before.type='button';before.className='od-pay-back';before.textContent='이전';
   const stage=document.createElement('div');
   stage.className='od-pay-stage';stage.tabIndex=-1;
   const recap=document.createElement('button');
   recap.type='button';recap.className='od-pay-recap';
   const problem=document.createElement('p');
   problem.className='od-pay-problem';problem.setAttribute('role','alert');problem.hidden=true;
   if(title)title.textContent=p.name||'업체 정보';
   let details;
   if(verified){
     details=document.createElement('details');details.className='od-verified-contact';
     const summary=document.createElement('summary'),caption=document.createElement('strong'),value=document.createElement('span');
     caption.textContent='업체 연락처';
     const update=()=>{value.textContent=phoneView(phone.value)||'입력하기'};
     phone.addEventListener('input',update);update();
     contact.before(details);summary.append(caption,value);details.append(summary,contact);
   }
   const socialField=social?.closest('label');
   const base=dialog||form;
   form.noValidate=true;
   form.prepend(stage);button.before(before);
   if(portal)button.parentElement.before(problem);else form.append(problem);
   const picker=fields.includes('logo')&&steps.some(optional)?logoPicker(form,caption):null;
   if(picker)(socialField||problem).before(picker);
   if(socialField||picker)(socialField||picker).after(recap);
   const [bank,number,holder]=inputs;
   if(portal){
     const group=document.createElement('div');
     group.className='od-bank-group';
     bankFields[0].before(group);
     group.append(...bankFields);
     bankFields.splice(0,bankFields.length,group);
   }
   [bank,number,holder].forEach((node,i)=>{if(!node.placeholder)node.placeholder=['예: 농협','숫자만 입력','예금주명'][i]});
   number.inputMode='numeric';
   const bankList=document.createElement('datalist');
   bankList.id='od-bank-suggestions';
   for(const name of ['KB국민은행','신한은행','우리은행','하나은행','NH농협은행','IBK기업은행','카카오뱅크','토스뱅크','케이뱅크','iM뱅크','새마을금고','우체국','부산은행','경남은행','신협','전북은행','광주은행','수협은행','SC제일은행']){
     const item=document.createElement('option');item.value=name;bankList.append(item);
   }
   bank.setAttribute('list',bankList.id);form.append(bankList);
   let index=0;
   let offset=continued?4:0;
   const progress=()=>scope.OngGuide?.meter?.(index+1+offset,steps.length+offset,'업체 정보')||'';
   form.advanceMeter=ready=>{
     if((offset>0)===ready)return;
     offset=ready?4:0;
     const header=stage.shadowRoot?.querySelector('.od-payment-intro');
     if(!header)return;
     header.parentElement.querySelector('.guide-meter')?.remove();
     header.insertAdjacentHTML('beforebegin',progress());
   };
   if(dialog&&scopeKey&&p.directoryRevision!=null&&scope.OngGuide){
     const version=JSON.stringify([p.directoryRevision,p.bankRegistered,steps]);
     const restore=scope.OngGuide.take(scopeKey,version);
     const other=form.querySelector('#profile-inquiry'),separate=form.querySelector('#profile-separate');
     const fields=[phone,other,...inputs,social];
     if(restore)restore((step,values,split)=>{
       if(separate&&separate.checked!==split){
         separate.checked=split;separate.dispatchEvent(new Event('change'));
       }
       fields.forEach((field,i)=>{
         if(field&&!field.readOnly&&field.value!==values[i]){
           field.value=values[i];field.dispatchEvent(new Event('input',{bubbles:true}));
         }
       });
       index=Math.max(0,steps.indexOf(step));
     });
     form.pausePayment=()=>{
       if(button.disabled||!form.isConnected)return false;
       const values=fields.map(field=>field?.value||''),step=steps[index],split=!!separate?.checked;
       if(drafts.get(form)){
         drafts.delete(form);u.notify('다시 열면 로고 사진을 새로 선택해 주세요.');
       }
       scope.OngGuide.hold(scopeKey,version,step,apply=>apply(step,values,split));
       return true;
     };
   }
   function caption(){
     const chosen=drafts.get(form);
     if(chosen?.pending)button.setAttribute('aria-busy','true');else button.removeAttribute('aria-busy');
     const skippable=optional(steps[index])&&!chosen&&
       (steps[index]!=='instagram'||!social.value.trim());
     button.textContent=index<steps.length-1?'다음':chosen?.pending?'사진 읽는 중…':skippable?'건너뛰고 저장':finish;
   }
   function draw(focus=true){
     const step=steps[index],ig=step==='instagram',pay=step==='bank',promo=optional(step);
     form.dataset.payStep=base.dataset.payStep=step;
     if(contact)(details||contact).hidden=verified?!pay:step!=='contact';
     if(details&&!pay)details.open=false;
     for(const field of bankFields)field.hidden=!pay;
     if(socialField)socialField.hidden=!ig;
     if(picker)picker.hidden=!promo;
     before.hidden=!index;
     if(dialog){$('profile-later').hidden=!!index;$('profile-close').setAttribute('aria-label','나중에 입력하기')}
     problem.hidden=true;
     const heading=pay?'입금 계좌를 등록해 주세요':promo?promotionLabel(fields):'업체 연락처를 입력해 주세요';
     const art=pay?'bank':promo?promotionArt(fields):'identity';
     const meter=progress();
     const hint=promo?'<p>옹동2 홍보에 활용돼요.</p>':'';
     u.island(stage,meter+'<div class="od-payment-intro'+(promo?' od-brand-first':'')+'">'+u.stageArt(art,'first-setup')+
       '<div><h2>'+heading+'</h2>'+hint+'</div></div>');
     if(promo){
       const label=document.createElement('strong'),edit=document.createElement('span');
       label.textContent=steps.includes('bank')?bank.value.trim()+' '+number.value.trim()+'　'+holder.value.trim():phoneView(phone.value);
       edit.textContent='수정';
       recap.replaceChildren(label,edit);
     }
     recap.hidden=!promo;
     caption();
     if(focus){
       stage.focus({preventScroll:true});
       const scroll=dialog?.querySelector('.sheet-content')||el('.inside');
       if(scroll)scroll.scrollTop=0;
     }
   }
   function back(){
     if(!index||button.disabled)return;
     index--;draw();
   }
   function invalid(){
     const numberOK=v=>/^0\d{8,10}$/.test(v.replace(/[^0-9]/g,''));
     if(contact){
       if(!numberOK(phone.value))return [phone,'업체 연락처를 확인해 주세요.'];
       const separate=form.querySelector('#profile-separate')?.checked,other=form.querySelector('#profile-inquiry');
       if(separate&&other?.value.trim()&&!numberOK(other.value))return [other,'문의 전화번호를 확인해 주세요.'];
     }
     if(steps[index]==='contact'||!steps.includes('bank'))return;
     if(!bank.value.trim())return [bank,'은행을 선택하거나 입력해 주세요.'];
     if(!/^[\d -]{5,40}$/.test(number.value.trim())||number.value.replace(/\D/g,'').length<5)return [number,'계좌번호를 확인해 주세요.'];
     if(!holder.value.trim())return [holder,'예금주를 입력해 주세요.'];
   }
   function showError(input,text){
     const dest=contact?.contains(input)?(verified?'bank':'contact'):'bank';
     if(steps.includes(dest)&&dest!==steps[index]){index=steps.indexOf(dest);draw()}
     if(details&&contact.contains(input))details.open=true;
     input.setAttribute('aria-invalid','true');problem.textContent=text;problem.hidden=false;
     input.focus();
   }
   before.onclick=recap.onclick=back;
   form.addEventListener('input',ev=>{
     problem.hidden=true;ev.target.removeAttribute('aria-invalid');
     if(ev.target===social)caption();
   });
   form.addEventListener('submit',ev=>{
     if(button.disabled){ev.preventDefault();ev.stopImmediatePropagation();return}
     if(drafts.get(form)?.pending){
       ev.preventDefault();ev.stopImmediatePropagation();
       const message=picker.querySelector('#setup-logo-status');
       message.textContent='사진을 읽고 있어요. 잠시 후 저장해 주세요.';message.hidden=false;
       return;
     }
     const bad=invalid();
     if(!bad&&index===steps.length-1)return;
     ev.preventDefault();ev.stopImmediatePropagation();
     if(bad){showError(...bad);return}
     index++;draw();
   },true);
   draw(false);
 }
 scope.OngProfile={index,paymentCount,firstPayment,autoPayment,promotionHint,selectedLogo,attachLogo};
})(window);
