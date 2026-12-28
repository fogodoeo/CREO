'use strict';
// A shared vendor index for the Kakao portal and event links. Keep the original,
// authorized controls live. A section can never grant a capability by itself.
(function(scope){
 const u=scope.OngMobile;if(!u)return;
 const {btn,ic,icon,e,cell,frameLead,day,chevron,logo,row,dot,el}=u;
 const $=id=>document.getElementById(id);
 const title={instagram:'인스타그램',logo:'업체 로고',contact:'연락처',businessNo:'사업자등록번호',permit:'양도인 정보',bank:'입금 계좌',card:'카드 결제',
   inquiry:'낙찰자 문의 번호',address:'사업장 주소',staff:'직원 관리',more:'계정 관리',settings:'계좌와 연락처'};
 const glyph={instagram:'instagram',contact:'phone',businessNo:'folder',permit:'note',bank:'account',card:'card',staff:'person',inquiry:'phone',address:'pin',more:'person'};
 const scene={logo:'shop',contact:'identity',bank:'bank',card:'bank',settings:'bank',more:'profile',staff:'identity'};
 const portalActions={contact:'edit-contact',bank:'edit-bank',businessNo:'edit-business-registration',address:'edit-address',inquiry:'edit-inquiry'};
 const end=value=>String(value||'').replace(/\D/g,'').slice(-4);
 const phoneView=s=>scope.CreoContactNumber?.format(s)||s;
 function index(o){
   const {node,portal=false,action,p,tools}=o;
   if(!node||!p)return false;
   const form=portal?node:node.querySelector('#profile-form');
   if(!form)return false;
   const name=p.name||o.name,owner=portal?p.role==='owner':true;
   const permit=form.querySelector('[data-transfer-preferences],#edit-transfer-profile');
   const canLogo=!!form.querySelector('#logo-file,#profile-logo-file');
   const social=scope.OngInstagram,canSocial=!!(owner&&social&&o.saveInstagram);
   const contact=p.phone||$('profile-phone')?.value;
   const card=form.querySelector('#profile-card');
   const required=p.required||[];
   const setup=portal&&p.setupRequired&&owner;
   const account=p.bankRegistered||p.bankAccount;
   const missing=()=>!!(permit&&!['held','none'].includes(permit.dataset.permitStatus)||required.length||owner&&(!contact||!account));
   let which='',reader;
   const picture=()=>portal?p.logoUrl:form.querySelector('#profile-logo-content img')?.getAttribute('src')||'';
   function line(part,sub='',value='',enabled=true,missing=false){
     const graphic=part==='instagram'&&!p.instagramId?'<span class="social-mini">'+u.stageArt('instagram','row')+'</span>':part==='logo'?logo({name,logo:picture()},'business-logo'):ic(glyph[part],22,1.95);
     const trail=missing?dot('등록 필요'):value?'<span class="pref-value">'+e(value)+'</span>':'';
     const body=graphic+cell(e(title[part]),e(sub))+trail;
     const control=enabled?btn('business:'+part,body+chevron,'row profile-option'+(part==='instagram'?' social-option':'')):'<div class="row profile-option">'+body+'</div>';
     return '<div class="profile-line'+(missing?' profile-missing':'')+'">'+control+'</div>';
   }
   function identity(){
     const value=permit?.dataset.permitStatus;
     const complete=value==='held'||value==='none';
     return (permit?line('permit','야생동물 영업허가',value==='held'?'보유':value==='none'?'해당 없음':'',true,!complete):'')+
       (value==='none'&&scope.OngGuide?scope.OngGuide.permitNotice(true):'');
   }
   function body(){
     const isNew=required.includes('contact');
     const primary=setup?frameLead(isNew?'연락처를 등록해 주세요':'입금 계좌를 등록해 주세요',isNew?'identity':'bank'):
        frameLead('업체정보',!account&&owner?'bank':!contact&&owner?'identity':'shop');
     if(setup)return '<div class="wrap business profile-setup">'+primary+'<slot name="native"></slot></div>';
     if(which)return '<div class="wrap business profile-detail">'+frameLead(title[which],scene[which]||'profile')+
       '<slot name="native"></slot>'+btn('business:back','업체정보로 돌아가기','quietlink frame-all')+'</div>';
     const number=p.businessRegistrationNumber;
     const bank=owner?line('bank','',account?p.bankName||'등록됨':'',true,!account):'';
     const extras=portal?'<section class="surface profile-sheet" aria-label="계정">'+
       (owner?line('inquiry','',p.inquiryPhoneMode==='shared'?'업체 연락처와 같음':phoneView(p.inquiryPhone)||'미공개'):'')+
       line('address',p.address||'',!p.address?'미등록':'',owner)+
       (owner?line('staff','',p.requests?.length?'승인 대기 '+p.requests.length+'명':''):'')+line('more')+'</section>':'';
     return '<div class="wrap business">'+primary+'<section class="surface profile-sheet" aria-label="업체정보">'+
       line('logo','',picture()?(canLogo?'변경':'등록됨'):canLogo?'등록':'미등록',canLogo)+
       (canSocial||p.instagramId?line('instagram','',p.instagramId?'@'+p.instagramId:'추가',canSocial):'')+
       line('contact',!portal&&p.inquiryPhoneMode==='separate'&&p.inquiryPhone&&phoneView(p.inquiryPhone)!==phoneView(contact)?'문의 전화 별도':'',phoneView(contact),owner,!contact)+
       (portal&&owner?line('businessNo','',number?'끝자리 '+end(number):''):'')+identity()+bank+
       (card?line('card','',card.checked?'사용':'미사용'):'')+
       '</section>'+extras+'<div hidden><slot name="native"></slot></div></div>';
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
   function openPart(k){
     if(k==='instagram')return socialEditor();
     if(k==='save-social')return saveSocial();
     if(k==='permit')return permit?.click();
     if(k==='off'){
       u.closeSheet();card.checked=false;
       card.dispatchEvent(new Event('input',{bubbles:true}));return;
     }
     if(portal&&portalActions[k])return $(portalActions[k])?.click();
     if(k==='logo'&&portal&&!picture())return $('logo-file')?.click();
     if(!Object.hasOwn(title,k)&&k!=='back')return;
     if(k==='back'&&o.back)return o.back(()=>{which='';draw()});
     which=k==='back'?'':k;draw();
   }
   function handle(cmd,b){
     if(cmd.startsWith('business:'))return openPart(cmd.split(':')[1]);
     if(cmd==='dock:me'&&which)return openPart('back');
     return action(cmd,b);
   }
   function draw(){
     const key='business:'+(o.id||name)+':'+which;
     const header=which?icon('business:back','back','업체정보로 돌아가기'):tools||'';
     const due=missing();
     const ok=u.page({role:'shop',zone:'me',name,logo:picture(),tools:header,key,body:body(),profile:due,todo:due?1:0,
        action:handle,dispose:()=>{reader?.disconnect();delete node.dataset.ongPart;delete node.dataset.ongScope}});
     if(!ok)return false;
     u.slot(node);node.dataset.ongPart=setup?'setup':which||'index';node.dataset.ongScope=portal?'portal':'event';
     if(permit||canLogo){
       reader=new MutationObserver(()=>{
         if(u.state()?.key===key)u.profileStatus(missing());
         if(!which&&!setup&&u.state()?.key===key){
           const old=el('.profile-sheet');
           if(!old)return;
           const temp=document.createElement('template');temp.innerHTML=body();
           const fresh=temp.content.querySelector('.profile-sheet');
           if(fresh&&old.innerHTML!==fresh.innerHTML)old.replaceWith(fresh);
         }
       });
       if(permit)reader.observe(permit,{attributes:true,attributeFilter:['data-permit-status']});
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
 // The first submission uses the same validated controls as the profile.
 // A verified number stays editable, but doesn't push the bank fields off screen.
 function firstPayment(form,title){
   if(!form||!title||!u.active())return;
   const contact=form.querySelector('.vendor-contact-settings'),phone=contact?.querySelector('input[type=tel]');
   let details;
   if(phone&&/^0\d{8,10}$/.test(phone.value.replace(/[ -]/g,''))){
     details=document.createElement('details');details.className='od-verified-contact';
     const summary=document.createElement('summary'),caption=document.createElement('strong'),value=document.createElement('span');
     caption.textContent='업체 연락처';
     const update=()=>{value.textContent=phoneView(phone.value)||'입력하기'};
     phone.addEventListener('input',update);update();
     contact.before(details);summary.append(caption,value);details.append(summary,contact);
     new MutationObserver(()=>{if(contact.querySelector('[aria-invalid=true]'))details.open=true})
       .observe(contact,{subtree:true,attributes:true,attributeFilter:['aria-invalid']});
   }
   const art=document.createElement('span');art.className='od-setup-icon';art.setAttribute('aria-hidden','true');title.append(art);
   function paint(key){
     if(art.dataset.scene===key)return;
     art.dataset.scene=key;u.island(art,'<span class="od-island-art">'+u.stageArt(key,'first-setup')+'</span>');
   }
   paint(details?'bank':'identity');
   form.addEventListener('focusin',event=>{
     const input=event.target;
     paint(input.id==='profile-instagram'?'instagram':contact?.contains(input)?'identity':'bank');
   });
 }
 scope.OngProfile={index,firstPayment};
})(window);
