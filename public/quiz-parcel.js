(function(root){
    'use strict';
    function mount(desk,data,request,refresh){
        const prizes=data.prizes||[];
        desk.hidden=!prizes.length;
        desk.parentElement.classList.toggle('only-prizes',Boolean(data.prizeOnly));
        const signature=JSON.stringify([data.channel.id,data.readOnly,prizes]);
        if(desk.dataset.signature===signature)return data.prizeOnly;
        desk.dataset.signature=signature;
        desk.replaceChildren();
        if(!prizes.length)return false;
        function add(parent,tag,text){
            const element=document.createElement(tag);
            element.textContent=text;
            parent.append(element);
            return element;
        }
        add(desk,'small',data.channel.name+' · 퀴즈 당첨');
        add(desk,'h2',prizes.every(p=>p.submittedAt)?'배송지 등록 완료':'당첨을 축하합니다!');
        for(const p of prizes){
            const card=add(desk,'article','');
            add(card,'h3',p.name);
            add(card,'p',p.delivery==='free'?'택배로 보내드립니다. 배송비는 주최 측이 부담합니다.':'상품은 무료입니다. 택배비는 받으실 때 결제해 주세요.');
            if(p.submittedAt||data.readOnly){
                add(card,'b',p.submittedAt?'택배 주소가 저장됐습니다. 변경은 진행자에게 문의해 주세요.':'배송지 등록이 마감됐습니다.');
                continue;
            }
            const form=add(card,'form','');
            function field(key,text,auto,max,pattern,placeholder){
                const label=add(form,'label',text);
                const input=add(label,'input','');
                input.name=key;
                input.autocomplete=auto;
                input.maxLength=max;
                input.required=key!=='detail';
                input.placeholder=placeholder||'';
                if(pattern){input.inputMode=key==='phone'?'tel':'numeric';input.pattern=pattern;}
                return input;
            }
            field('name','받는 분','name',50);
            field('phone','휴대폰 번호','tel',13,'010[ \\-]?[0-9]{4}[ \\-]?[0-9]{4}','010-0000-0000').type='tel';
            field('postcode','우편번호','postal-code',5,'[0-9]{5}','숫자 5자리');
            field('road','기본주소','address-line1',150,'','도로명과 건물번호 또는 지번').minLength=5;
            field('detail','상세주소','address-line2',110,'','동·호수 등 추가 주소가 있으면 입력');
            const error=add(form,'div','');
            error.setAttribute('role','alert');
            const button=add(form,'button','택배 주소 저장');
            button.type='submit';
            const requestId=crypto.randomUUID();
            form.onsubmit=async event=>{
                event.preventDefault();
                if(button.disabled)return;
                const fields=Object.fromEntries(new FormData(form));
                button.disabled=true;
                button.textContent='저장 중…';
                error.textContent='';
                try{
                    const result=await request('',{requestId,prizeAddress:{itemId:p.id,run:p.run,...fields}});
                    refresh(result);
                }catch(e){
                    error.textContent=e.message||'저장할 수 없습니다. 연결을 확인해 주세요.';
                    button.disabled=false;
                    button.textContent='택배 주소 저장';
                }
            };
        }
        if(!data.prizeOnly)add(desk,'p','일반 낙찰 개체의 수령지와 결제는 아래에서 따로 진행해 주세요.');
        return data.prizeOnly;
    }
    root.CreoQuizParcel={mount};
})(window);
