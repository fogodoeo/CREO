'use strict';
(function(scope){
 const u=scope.OngMobile;if(!u)return;
 const {e,day,ic}=u;
 async function open(host,request){
   const current=()=>host.isConnected&&host.closest('dialog[open]');
   const $=s=>host.querySelector(s);
   function error(message){
     host.innerHTML='<p role="alert">'+e(message)+'</p><button type="button" class="kit-retry">다시 확인</button>';
     $('button').onclick=()=>open(host,request);
   }
   let state;
   try{state=await request('read')}
   catch(err){if(current())error(/[가-힣]/.test(err.message)?err.message:'직수령 설정을 불러오지 못했어요.');return}
   if(!current())return;
   let busy=false;
   const area=state.address||state.suggestion||'';
   const description=day(state.date)+'　'+state.label;
   host.innerHTML='<p class="store-owner">'+e(description)+'</p>'+
     '<div class="store-fields">'+
       '<div class="store-caption"><label for="pickup-store-address">매장 주소</label>'+
       '<button type="button" class="store-find">'+ic('search',18)+'주소 검색</button></div>'+
       '<textarea rows="2" maxlength="160" autocomplete="off" id="pickup-store-address" placeholder="도로명과 건물번호, 상세 주소">'+e(area)+'</textarea>'+
       '<button class="store-reset" type="button" hidden>매장 주소로 되돌리기</button>'+
       '<p class="store-hint" id="store-description"></p></div>'+
     '<p class="store-warning" role="alert"></p><button type="button" class="cta store-save">저장</button>';
   const box=$('textarea'),submit=$('.store-save'),warning=$('.store-warning');
   box.setAttribute('aria-describedby','store-description');
   function paint(){
     const value=box.value.trim();
     $('.store-find').hidden=!!state.reason;box.readOnly=busy||!!state.reason;
     $('.store-find').disabled=busy;
     const reset=$('.store-reset');
     reset.hidden=!!state.reason||!state.storeAddress||value===state.storeAddress;
     reset.disabled=busy;
     const hasStore=!!value&&value===state.storeAddress;
     $('.store-hint').textContent=state.reason?(value?'낙찰자에게 표시되는 주소예요.':''):
       hasStore?'등록한 매장 주소예요. 이번 회차만 바꿀 수 있어요.':
       state.source&&value===area?state.source+'를 불러왔어요. 저장하면 낙찰자에게 보여요.':'이번 회차 낙찰자에게만 이 주소가 보여요.';
     warning.textContent=state.reason||'';
     submit.hidden=!!state.reason;
     submit.disabled=busy||state.enabled&&state.address===value;
     submit.textContent=busy?'저장 중…':state.enabled?'주소 변경':'이 주소로 직수령 켜기';
     if(state.reason&&!area)$('.store-fields').hidden=true;
   }
   $('.store-reset').onclick=()=>{box.value=state.storeAddress;box.removeAttribute('aria-invalid');paint();box.focus()};
   $('.store-find').onclick=()=>{if(scope.CreoTransferAddress)scope.CreoTransferAddress.open(box);else box.focus()};
   box.oninput=()=>{box.removeAttribute('aria-invalid');paint()};
   submit.onclick=async()=>{
     if(busy||state.reason||submit.disabled)return;
     const address=box.value.trim();
     if(!/\d/.test(address)||!/[가-힣a-zA-Z]/.test(address)||address.length<5){
       box.setAttribute('aria-invalid','true');warning.textContent='도로명과 건물번호 또는 지번을 입력해 주세요.';box.focus();return;
     }
     busy=true;paint();
     try{
       await request('save',{revision:state.revision,enabled:true,address});
       if(!current())return;
       u.closeSheet();u.notify(state.enabled?'직수령 주소를 변경했어요.':'이번 회차 직수령을 켰어요.');
     }catch(err){
       if(!current())return;
       busy=false;paint();
       const message=/[가-힣]/.test(err.message)?err.message:'설정을 저장하지 못했어요. 다시 시도해 주세요.';
       if(err.status===409||err.status===403)error(message);
       else warning.textContent=message;
     }
   };
   paint();
 }
 scope.OngPickup=Object.freeze({open});
})(window);
