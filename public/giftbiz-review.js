(() => {
    'use strict';
    const won=n=>n.toLocaleString('ko-KR')+'원';
    const stamp=date=>new Date(date).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
    const element=(type,cls,text)=>{
        const item=document.createElement(type);
        if(cls)item.className=cls;
        if(text!==undefined)item.textContent=text;
        return item;
    };
    function display(data,body){
        const total=data.groups.reduce((n,g)=>n+g.price*g.count,0);
        const sent=data.groups.reduce((n,g)=>n+g.sent,0);
        const count=data.groups.reduce((n,g)=>n+g.count,0);
        const headline=element('div','gift-totals');
        for(const [label,value] of [
            ['지급 예정 '+count+'장',won(total)],['옹동2 잔액',won(data.cash)],['카카오 발송',sent+'장']
        ]){
            const item=element('div');
            item.append(element('span','',label),element('strong','',value));
            headline.append(item);
        }
        const status=sent?'이미 발송된 선물이 있어요. 명단과 카카오 내역을 대조해 주세요.':
            data.groups.some(g=>!g.active||g.count!==g.stock)?'기간이 끝났거나 수량 확인이 필요한 템플릿이 있어요.':
            data.cash<total?'예정 금액보다 '+won(total-data.cash)+' 부족해요.':'전액 지급 시 '+won(data.cash-total)+' 남아요.';
        const rows=element('div','gift-breakdown');
        for(const g of data.groups){
            const d=element('div','gift-group');
            d.append(element('strong','',g.title),element('span','',won(g.price)+' × '+g.count+'장'),
                element('b','',won(g.price*g.count)),element('span',g.active?'gift-active':'gift-warning',g.active?'사용 가능':'사용 중지'),
                element('span','',g.sent+'장 발송 · '+g.stock+'장 남음'));
            rows.append(d);
        }
        const holds=element('ul','gift-held');
        for(const h of data.held){
            const li=element('li');
            li.append(element('span','',h.code+'  '+h.title),element('span','',h.reason),element('b','',won(h.price)));
            holds.append(li);
        }
        const lookup=element('details','gift-list');
        const people=data.groups.flatMap(g=>g.rows.map(r=>({...r,title:g.title,price:g.price})));
        const field=element('input');
        field.type='search';field.placeholder='전화번호 끝 4자리 또는 개체번호';field.autocomplete='off';
        field.maxLength=18;field.setAttribute('aria-label',field.placeholder);
        const result=element('p','gift-note');result.setAttribute('role','status');
        const list=element('ul','gift-roster');
        function find(){
            const term=field.value.trim().toUpperCase();
            const matches=people.filter(r=>[r.tail,r.code,r.name,r.title].some(v=>v.includes(term)));
            result.textContent=term?'검색 결과 '+matches.length+'건':'두 부에 모두 당첨되거나 여러 마리를 낙찰받은 경우 각각 표시합니다.';
            list.replaceChildren(...matches.map(r=>{
                const li=element('li');
                li.append(element('span','',r.title+(r.code?' '+r.code:'')),element('span','',r.name+'  '+r.tail),element('b','',won(r.price)));
                return li;
            }));
        }
        field.addEventListener('input',find);
        lookup.addEventListener('toggle',()=>{if(lookup.open)find();});
        lookup.append(element('summary','',data.totalPeople+'명 지급 명단 보기'),field,result,list);
        body.replaceChildren(headline,element('p','gift-note',status),rows,
            element('p','gift-note','옹동2 RTB · 카카오톡 전용 · 12월 31일까지'),
            element('h3','','지급 보류 '+data.held.length+'건'),holds,
            element('p','gift-note','보류 금액은 예정 금액에서 제외했어요.'),
            lookup,element('p','gift-note','명단은 12월 16일 기준 · 카카오 조회 '+stamp(data.checkedAt)));
    }
    window.openRtbGiftReview=()=>{
        if(document.querySelector('#rtb-gift-review'))return;
        const modal=element('dialog');modal.id='rtb-gift-review';
        modal.setAttribute('aria-labelledby','rtb-gift-title');
        const header=element('div','gift-header'),title=element('h2','','12월 15일 RTB 선물');
        title.id='rtb-gift-title';
        const close=element('button','','닫기'),refresh=element('button','','다시 조회');
        close.type=refresh.type='button';
        close.addEventListener('click',()=>modal.close());
        header.append(title,close);
        const body=element('div','gift-body'),foot=element('div','gift-foot');
        foot.append(element('span','','조회 전용 · 발송 잠금'),refresh);
        modal.append(header,body,foot);
        document.body.append(modal);
        let reading;
        function hide(){modal.close();}
        function dispose(){
            reading?.abort();
            document.removeEventListener('creo:operator-navigate',hide);
            window.removeEventListener('popstate',hide);
            window.removeEventListener('pagehide',hide);
            modal.remove();
        }
        async function load(){
            if(reading)return;
            const controller=new AbortController();
            reading=controller;
            const timeout=setTimeout(()=>controller.abort(),14000);
            refresh.disabled=true;
            const note=element('p','gift-note','카카오에서 템플릿과 발송 수량을 확인하고 있어요.');
            note.setAttribute('role','status');body.replaceChildren(note);
            try{
                const response=await fetch('/api/platform/channels/rtb-20261215/giftbiz-review',{
                    method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal
                });
                if(!modal.open)return;
                if(!response.ok){
                    note.textContent=response.status===401?'관리자로 다시 로그인해 주세요.':
                        response.status===503?'카카오 선물 연결을 기다리고 있어요.':'카카오 연결과 템플릿 설정을 확인해 주세요.';
                    return;
                }
                const data=await response.json();
                if(modal.open&&data.campaign==='rtb-20261215')display(data,body);
                else note.textContent='선택한 방송과 조회 결과가 달라요.';
            }catch{
                if(modal.open)note.textContent='내역을 불러오지 못했어요. 잠시 후 다시 조회해 주세요.';
            }finally{
                clearTimeout(timeout);reading=null;refresh.disabled=false;
            }
        }
        document.addEventListener('creo:operator-navigate',hide);
        window.addEventListener('popstate',hide);
        window.addEventListener('pagehide',hide);
        modal.addEventListener('close',dispose,{once:true});
        refresh.addEventListener('click',load);
        modal.showModal();
        load();
    };
})();
