document.addEventListener('DOMContentLoaded', () => {
    'use strict';
    const $=id=>document.getElementById(id), root=$('round-desk');
    if(!root)return;
    const D=CreoOperatorDesk, Shell=CreoOperatorShell, Home=CreoOperatorHome;
    const agenda=$('desk-agenda-dialog'), board=$('schedule-title').closest('section');
    const phoneView=window.matchMedia('(max-width:760px)');
    const wideView=window.matchMedia('(min-width:1040px)');
    const dateTitle=date=>/^\d{4}-\d\d-\d\d$/.test(date)?Number(date.slice(5,7))+'/'+Number(date.slice(8))+' ('+'일월화수목금토'[new Date(date+'T00:00:00Z').getUTCDay()]+')':'날짜 미정';
    function roundTitle(r){
        const title=Home.roundName(r)||'방송';
        return r.date?dateTitle(r.date)+' '+title:title;
    }
    function setupPicker(rounds,state){
        const picker=$('desk-round');
        picker.replaceChildren();
        for(const [key,label] of [['upcoming','진행·예정 방송'],['past','지난 방송']]){
            const list=Home.agenda(rounds,key);if(!list.length)continue;
            const group=document.createElement('optgroup');group.label=label;
            for(const r of list)group.append(new Option(roundTitle(r),Home.key(r)));
            picker.append(group);
        }
        picker.value=Home.key(state.round);
        picker.onchange=()=>{
            const selectedRound=rounds.find(r=>Home.key(r)===picker.value);
            if(!selectedRound)return;
            const search=Home.home(selectedRound.channelId,selectedRound.archiveId).split('?')[1];
            document.dispatchEvent(new CustomEvent('creo:operator-navigate',{detail:{search,push:true}}));
        };
    }
    function placeAgenda(){
        const show=!root.hidden&&current;
        $('desk-round-switch').hidden=!(show&&phoneView.matches);
        if(!show&&agenda.open)agenda.close();
        if(!agenda.open){
            const host=show&&wideView.matches?$('desk-agenda-slot'):$('desk-agenda-origin');
            if(board.parentElement!==host)host.append(board);
        }
    }
    function openAgenda(){
        agenda.append(board);agenda.showModal();$('schedule-filter').focus();
    }
    $('desk-agenda-open').onclick=openAgenda;
    $('desk-agenda-close').onclick=()=>agenda.close();
    agenda.addEventListener('close',placeAgenda);
    agenda.addEventListener('click',e=>{if(e.target.closest('a')||e.target===agenda)agenda.close();});
    phoneView.addEventListener('change',placeAgenda);
    wideView.addEventListener('change',placeAgenda);
    const esc=value=>CreoPlatform.escapeHtml(String(value??'')), won=D.currency;
    const results=$('desk-results'), search=$('desk-search'), inbox=$('desk-inbox'), tabs=$('desk-tabs');
    const scope=state=>state.channel.id+'@'+(state.archiveId||'');
    let current=null, index=null, snapshot=null, selected='vendors', selectedByHand=false, lookup=false, links={};
    let inboxValue=null, inboxLoaded=0, inboxVersion=0, reading=false, shownAt=0;
    let metricsMarkup='', actionMarkup='';
    const time=date=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false}).format(date);

    const mark=(label,tone='')=>`<span class="desk-mark ${tone}">${esc(label)}</span>`;
    const count=(number,unit='마리')=>number.toLocaleString('ko-KR')+unit;
    const phone=value=>/^01[016789]\d{7,8}$/.test(value||'')?
        `<a class="desk-phone" href="tel:${esc(value)}">${esc(D.formatPhone(value))}</a><button type="button" class="desk-copy" data-copy="${esc(value)}" aria-label="${esc(D.formatPhone(value))} 복사">복사</button>`:
        '<span class="desk-muted">연락처 미등록</span>';
    const href=(key,extra)=>links[key]?Shell.home(current,key,extra):'';
    const action=(url,label,cls='',other='')=>url?`<a class="${cls}" href="${esc(url)}" ${other}>${esc(label)}</a>`:'';
    const countLabel=(number,label,filter)=>`<button type="button" class="desk-stat" data-filter="${filter}"><span>${label}</span><strong>${number}</strong></button>`;
    function renderMetrics(data){
        const before=data.phase==='preparing'&&!index.sold.length;
        const n=data.intake;
        let html;
        if(before){
            const amount=n?count(n.submitted):'확인 필요';
            const warnings=n?[n.draft&&'작성 중 '+count(n.draft),n.changes_requested&&'수정 요청 '+count(n.changes_requested),n.unlinked&&'편성 연결 확인 '+count(n.unlinked)].filter(Boolean):[];
            if(n?.expectedVendorIds?.length){
                const missing=index.vendors.filter(v=>!v.phone&&!v.sourceOnly&&!v.unlinked);
                const names=missing.length<=2?' · '+missing.map(v=>v.name).join(', '):'';
                if(missing.length)warnings.push('연락처 미등록 '+count(missing.length,'곳')+names);
            }
            html=`<div class="desk-main-stat"><span>경매 등록</span><strong>${count(index.prepared)}</strong></div>
                ${countLabel(count(index.vendors.length,'곳'),'참여 업체','vendors')}
                ${n||data.intakeUnavailable?countLabel(amount,'출품 검토 대기','submitted'):''}
                ${n?countLabel(count(n.approved),'승인 완료','approved'):''}
                ${warnings.length?'<p class="desk-warning">'+esc(warnings.join(' · '))+'</p>':''}`;
        }else{
            const details=[index.passed&&'유찰 '+count(index.passed),data.inactiveCount&&'취소·환불 '+count(data.inactiveCount),index.conflicts&&'거래 연결 확인 '+count(index.conflicts,'건'),index.unknown&&'연락처 미확인 '+count(index.unknown,'건')].filter(Boolean);
            html=`<div class="desk-main-stat"><span>총 낙찰금 <small>${count(index.sold.length)}</small></span><strong>${won(index.amount)}</strong></div>
                ${countLabel(count(index.buyers.length,index.unknown?'건':'명'),'낙찰자','buyers')}
                ${countLabel(count(index.missing.length,index.unknown?'건':'명'),'수령 미입력','missing')}
                ${countLabel(count(index.pending.length,index.unknown?'건':'명'),'결제 미완료','pending')}
                ${details.length?'<p class="desk-note">'+esc(details.join(' · '))+' · 낙찰금은 배송비와 할인 적용 전 기준</p>':''}`;
        }
        if(index.live)html+=`<p class="desk-live">경매 중 <strong>${esc(index.live.code)} · ${esc(index.live.vendorName)}</strong></p>`;
        if(metricsMarkup!==html){
            $('desk-metrics').innerHTML=html;
            metricsMarkup=html;
        }
    }
    function renderActions(phase){
        const before=phase==='preparing',onAir=phase==='live';
        const preview=Shell.displays(current).find(d=>d.key==='p2')?.href;
        const gifts=current.round.channelId==='rtb-20261215'&&!current.round.archiveId;
        const tasks=[
            ...(before?[['intake','출품 검토'],['items','경매 순서'],['numberLabels','번호 라벨']]:[]),
            ...(before||onAir?[['broadcast','P2 제어',{panel:'p2'}],['preview','P2 미리보기'],['broadcast','송출 설정']]:[]),
            ...(!before?[['shipping','낙찰·결제'],['print','수령 라벨',{action:'labels'}],['dodosi','도도시 접수'],['organizer','업체 정산'],['report','정산표·엑셀']]:[]),
            ...(gifts?[['gifts']]:[]),
            ['schedule','전체 일정']
        ];
        const html=tasks.map(([key,label,extra])=>{
            if(key==='schedule')return '<button type="button" data-schedule aria-haspopup="dialog">전체 일정</button>';
            if(key==='gifts')return '<button type="button" data-rtb-gifts aria-haspopup="dialog">네이버페이 선물</button>';
            if(key==='preview')return action(preview,label,'','target="_blank" rel="noopener"');
            return action(href(key,extra),label);
        }).join('');
        const actions=$('desk-actions');
        const menu='<button type="button" data-more-tasks aria-expanded="false">더 보기</button>';
        if(actionMarkup!==html) {
            actionMarkup=html;
            actions.innerHTML=html+menu;
            actions.querySelectorAll('a').forEach((a,i)=>{if(i>=2)a.classList.add('desk-extra');});
            actions.classList.remove('expanded');
            actions.querySelector('[data-more-tasks]').hidden=!actions.querySelector('.desk-extra');
        }

    }
    function paintInbox(value) {
        if(!value || root.hidden){inbox.hidden=true;inbox.replaceChildren();return;}
        const reports=value.reports, failed=value.unavailable?.length;
        const opened=inbox.querySelector('details')?.open;
        const lines=reports.map(report=>{
            const url=D.reportLink(report);
            const detail=`<span class="desk-report-title"><strong>${esc(report.vendorName)}</strong><small>${esc(roundTitle({name:report.channelName,date:report.date}))}</small></span>
                <b>${report.amount===null?'금액 확인':won(report.amount)}</b>
                <span>${url?'신고 확인':'회차 연결 확인'}</span>`;
            return url?`<a class="desk-report" href="${esc(url)}">${detail}</a>`:`<div class="desk-report">${detail}</div>`;
        }).join('');
        const warning=failed?'<p class="desk-warning" role="alert">일부 회차의 신고를 읽지 못했어요. <button type="button" data-retry>다시 확인</button></p>':'';
        const title=reports.length?`<span class="desk-inbox-count"><span class="desk-mobile-scope">전체 </span>정산 신고 ${reports.length}건</span><span class="desk-inbox-sample">${esc(reports[0].vendorName)} ${reports[0].amount===null?'':won(reports[0].amount)}${reports.length>1?' <span class="desk-inbox-extra">외 '+(reports.length-1)+'건</span>':''}</span>`:'';
        inbox.hidden=!reports.length&&!failed;
        inbox.innerHTML=(title?`<details ${opened?'open':''}><summary>${title}<span>전체 회차</span></summary>${lines}</details>`:'')+warning;
    }
    async function refreshInbox(force=false) {
        if(!current||root.hidden||document.hidden||reading)return;
        if(!force && inboxValue && Date.now()-inboxLoaded<45000){if(inbox.hidden)paintInbox(inboxValue);return;}
        const version=++inboxVersion;
        reading=true;
        try{
            const data=await CreoPlatform.api('operator-reports',{cache:'no-store'});
            if(version!==inboxVersion)return;
            if(!Array.isArray(data.reports))throw Error();
            if(JSON.stringify(inboxValue)!==JSON.stringify(data)||inbox.hidden)paintInbox(data);
            inboxValue=data;inboxLoaded=Date.now();
        }catch(error){
            if(version!==inboxVersion)return;
            if(error.status===401){document.dispatchEvent(new CustomEvent('creo:operator-auth-expired'));return;}
            inboxValue=null;inboxLoaded=0;paintInbox({reports:[],unavailable:['error']});
        }finally{if(version===inboxVersion)reading=false;}
    }
    function tabChoices(){
        const choices=[['vendors','업체별']];
        if(index.sold.length || snapshot.phase!=='preparing')choices.push(['buyers','낙찰자'],['missing','수령 미입력'],['pending','결제 미완료'],['follow','미정산']);
        else if(snapshot.intake){
            choices.push(['submitted','검토 대기']);
            if(snapshot.intake.expectedVendorIds?.length)choices.push(['outstanding','미제출']);
        }
        return choices;
    }
    function renderTabs(){
        const choices=tabChoices();
        if(selected==='all'||search.value.trim())choices.unshift(['all','전체']);
        if(!choices.some(([key])=>key===selected))selected='vendors';
        const html=choices.map(([key,title])=>`<button type="button" data-tab="${key}" aria-label="${title}${index[key]?.length?' '+index[key].length:''}" aria-pressed="${selected===key}">${({vendors:'업체',buyers:'낙찰자',missing:'미입력',pending:'미결제'})[key]||title}${index[key]?.length?' <span>'+index[key].length+(['submitted','outstanding'].includes(key)?'곳':'')+'</span>':''}</button>`).join('');
        if(tabs.innerHTML!==html){
            const focus=tabs.contains(document.activeElement)?document.activeElement.dataset.tab:null;
            tabs.innerHTML=html;
            if(focus)tabs.querySelector('[data-tab="'+focus+'"]')?.focus({preventScroll:true});
        }
    }
    function buyerAction(row){
        const link=links.shipping&&!row.sourceOnly?D.buyerLink(current,row):'';
        if(!link)return links.shipping?action(href('shipping',{desktop:'1'}),'낙찰 내역 확인','desk-detail-link'):'';
        return action(link,'수령·결제 확인','desk-detail-link');
    }
    function itemLine(row,showBuyer) {
        const sold=row.status==='sold';
        const state=sold?(row.payment==='check_identity'?'수령·결제 미확인':row.method==='delivery'?'배송 '+won(row.shipping):row.method==='pickup'?'직수령':'수령 미입력'):
            ({passed:'유찰',waiting:'경매 대기',live:'경매 중'}[row.status]||'');
        return `<li><div><strong>${esc(row.code)}</strong> ${esc(sold&&showBuyer?row.name:row.vendorName)}
            <small>${esc(state)}${sold?' · '+esc(D.label(row)):''}</small></div>
            ${sold?'<b>'+won(row.amount)+'</b>'+buyerAction(row):''}</li>`;
    }
    function vendorRow(v){
        const preparing=snapshot.phase==='preparing'&&!index.sold.length;
        const tally=v.entries;
        const summary=preparing?[tally?.submitted&&mark('검토 대기 '+tally.submitted,'attention'),
            tally?.draft&&mark('작성 중 '+tally.draft),tally?.changes_requested&&mark('수정 요청 '+tally.changes_requested,'attention'),
            tally?.unlinked&&mark('연결 확인','attention')]:
            [v.reported&&mark('정산 신고','attention'), v.review&&mark('입금 확인','attention'),v.conflicts&&mark('거래 연결 확인','attention'),
             v.missing&&mark('수령 미입력 '+v.missing,'attention'),v.pending&&mark('결제 미완료 '+v.pending)];
        const sum=selected==='follow'?(v.review?'확인 필요':v.balance===null?'금액 미확인':won(v.balance)):
            preparing?'등록 '+count(v.rows.length):won(v.amount);
        const meta=preparing?(tally?'승인 '+count(tally.approved):''):'낙찰 '+count(v.sold.length);
        const contact=[v.manager,D.formatPhone(v.phone)].filter(Boolean).join(' · ')||'연락처 미등록';
        const note=!preparing&&!v.unlinked?D.missingNote(roundTitle(current.round),v):'';
        const reviewStatus=tally?.submitted?'submitted':tally?.changes_requested?'changes_requested':
            tally?.draft?'draft':tally?.approved?'approved':'';
        const edit=preparing?action(href('intake',{vendor:v.id,status:reviewStatus}),'출품 검토','desk-detail-link'):
            action(!v.unlinked&&href('organizer',{vendor:v.id}),'업체 정산','desk-detail-link');
        return `<details class="desk-row" data-row="v:${esc(v.id)}">
            <summary><span class="desk-person"><strong>${esc(v.name)}</strong><small>${esc(contact)}</small></span>
             <span class="desk-flags">${summary.filter(Boolean).join('')}</span>
             <span class="desk-sum"><b>${esc(sum)}</b><small>${esc(meta)}</small></span></summary>
            <div class="desk-detail"><div class="desk-contact">${phone(v.phone)}${edit}</div>
            ${!preparing&&v.balance!=null?'<p>정산 잔액 '+(v.review?'입금 내역 확인 필요':won(v.balance))+(v.reported?' · 입금 신고 확인 전':'')+'</p>':''}
            ${note?'<div class="desk-nudge"><button type="button" data-nudge="'+esc(v.id)+'">수령 미입력 안내문 복사</button><p hidden></p></div>':''}
            ${v.rows.length?'<ul>'+v.rows.map(r=>itemLine(r,true)).join('')+'</ul>':'<p>아직 경매에 등록된 개체가 없어요.</p>'}</div>
        </details>`;
    }
    function buyerRow(b) {
        const codes=b.rows.map(r=>r.code).join(' · ');
        const names=b.names.join(' / ')||b.name;
        const vendorNames=b.vendors.join(' · ');
        const issues=[b.rows.some(r=>r.payment==='check_identity')&&mark('거래 연결 확인','attention'),
            b.missing&&mark('수령 미입력','attention'),!b.pending&&mark('결제 완료','good'),
            b.pending&&mark(b.rows.length===1?D.label(b.rows[0]):'결제 미완료 '+b.pending)];
        const contacts=[...new Map(b.rows.map(row=>[row.vendorId,row])).values()].map(row=>
            `<div class="desk-contact"><strong>${esc(row.vendorName)}</strong>${phone(row.vendorPhone)}</div>`).join('');
        return `<details class="desk-row" data-row="b:${esc(b.id)}">
           <summary><span class="desk-person"><strong>${esc(names)}</strong><small>${esc(D.formatPhone(b.phone)||'연락처 미확인')} · ${esc(vendorNames)}</small></span>
           <span class="desk-flags">${issues.filter(Boolean).join('')}</span>
           <span class="desk-sum"><b>${won(b.amount)}</b><small>${esc(codes)}</small></span></summary>
           <div class="desk-detail"><div class="desk-contact"><strong>낙찰자</strong>${phone(b.phone)}</div>
           <ul>${b.rows.map(row=>itemLine(row,false)).join('')}</ul>${contacts}</div>
        </details>`;
    }
    function group(title,rows,format,total){
        if(!rows.length)return '';
        return `<section class="desk-group"><div class="desk-list-head"><h3>${title} <span>${rows.length}</span></h3><span>${total}</span></div>${rows.map(format).join('')}</section>`;
    }
    function paintResults(remember=true){
        if(!index)return;
        renderTabs();
        const term=search.value.trim();
        const lists=D.search(index,term,selected);
        const before=snapshot.phase==='preparing'&&!index.sold.length;
        const amountCaption=selected==='follow'?'정산 잔액':before?'경매 등록':'낙찰 합계';
        const caption=selected==='missing'?'수령 미입력 낙찰자':selected==='pending'?'결제 미완료 낙찰자':'낙찰자';
        const opened=remember?new Set([...results.querySelectorAll('details[open]')].map(el=>el.dataset.row)):new Set();
        const heading=({follow:'정산 확인 업체',submitted:'검토 대기 업체',outstanding:'미제출 업체'})[selected]||'참여 업체';
        const note=selected==='pending'||selected==='missing'?'<p class="desk-note">금액은 낙찰자별 전체 합계예요.</p>':
            selected==='outstanding'?'<p class="desk-note">출품 계정이 연결된 업체 중 제출·등록한 개체가 없는 곳이에요. 작성 중인 업체도 포함해요.</p>':
            selected==='follow'?'<p class="desk-note">입금 신고, 미수금, 초과 입금, 회차 미지정 건이 있는 업체예요.</p>':'';
        let html=group(heading,lists.vendors,vendorRow,amountCaption)+group(caption,lists.buyers,buyerRow,'낙찰 합계');
        const n=lists.vendors.length+lists.buyers.length;
        if(!n){
            const empty=term?'일치하는 내역이 없어요.':({missing:index.conflicts?'거래 연결이 필요한 건은 미결제에서 먼저 확인해 주세요.':'수령 미입력 내역이 없어요.',pending:'결제 미완료 내역이 없어요.',buyers:'아직 낙찰된 개체가 없어요.',follow:'확인할 업체 정산이 없어요.',submitted:'검토를 기다리는 출품이 없어요.',outstanding:'미제출 업체가 없어요.'}[selected]||'이 회차에 등록된 업체가 없어요.');
            html=`<div class="desk-empty">${empty}${term?'<button type="button" data-clear>검색 초기화</button>':''}</div>`;
        }
        results.classList.toggle('single-view',selected!=='all');
        results.innerHTML=note+html;
        results.setAttribute('aria-busy','false');
        results.querySelectorAll('details').forEach(el=>{if(opened.has(el.dataset.row))el.open=true;});
        $('desk-announcement').textContent='업체 '+lists.vendors.length+'곳, 낙찰자 '+lists.buyers.length+'건';
    }
    function blank(){
        index=null;snapshot=null;shownAt=0;
        metricsMarkup='';$('desk-metrics').replaceChildren();tabs.replaceChildren();
        $('desk-time').textContent='';$('desk-announcement').textContent='';
        results.setAttribute('aria-busy','true');
        results.innerHTML='<p class="desk-empty">회차 정보를 불러오는 중…</p>';
    }
    function setTab(key){
        if(!index)return;
        selected=key;selectedByHand=true;
        paintResults(false);
    }
    function queryInput(){
        const looking=!!search.value.trim();
        if(!lookup&&looking){selected='all';selectedByHand=false;}
        if(!looking&&selected==='all')selected='vendors';
        lookup=looking;paintResults(false);
    }
    search.addEventListener('input',queryInput);
    root.addEventListener('click',async e=>{
        const button=e.target.closest('button');if(!button)return;
        if(button.dataset.tab)return setTab(button.dataset.tab);
        if(button.hasAttribute('data-clear')){search.value='';queryInput();search.focus();return;}
        if(button.hasAttribute('data-rtb-gifts')){
            if(current?.round?.channelId==='rtb-20261215'&&!current.round.archiveId)window.openRtbGiftReview();
            return;
        }
        if(button.hasAttribute('data-more-tasks')){
            const open=$('desk-actions').classList.toggle('expanded');
            button.setAttribute('aria-expanded',String(open));button.textContent=open?'접기':'더 보기';return;
        }
        if(button.hasAttribute('data-schedule')){
            openAgenda();return;

        }
        if(button.dataset.filter){
            const key=button.dataset.filter;
            if(key==='approved'||(key==='submitted'&&!snapshot?.intake)){
                if(links.intake)location.assign(href('intake',key==='approved'?{status:'approved'}:{}));
                return;
            }
            search.value='';lookup=false;setTab(key);tabs.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
            root.querySelector('.desk-lookup').scrollIntoView({block:'start'});return;
        }
        if(button.dataset.nudge&&index) {
            const vendor=index.vendors.find(v=>v.id===button.dataset.nudge);
            if(!vendor)return;
            const note=D.missingNote(roundTitle(current.round),vendor);
            if(!note)return;
            const preview=button.nextElementSibling;
            preview.hidden=false;preview.textContent=note;
            try{
                await navigator.clipboard.writeText(note);
                button.textContent='안내문 복사됨';
                $('desk-announcement').textContent='안내문을 복사했어요. 자동으로 발송되지 않습니다.';
            }catch{button.textContent='아래 문구를 길게 눌러 복사';}
            setTimeout(()=>{button.textContent='수령 미입력 안내문 복사';},2600);
            return;
        }
        if(button.dataset.copy){
            try{await navigator.clipboard.writeText(button.dataset.copy);button.textContent='복사됨';}
            catch{button.textContent='길게 눌러 복사';}
            setTimeout(()=>{button.textContent='복사';},2000);return;
        }
        if(button.hasAttribute('data-retry'))return refreshInbox(true);
        if(button.id==='desk-refresh'){
            $('desk-time').textContent='다시 불러오는 중…';
            document.dispatchEvent(new CustomEvent('creo:desk-refresh'));refreshInbox(true);
        }
    });
    document.addEventListener('creo:operator-ready',event=>{
        const next=event.detail.state;
        const switched=!current||scope(current)!==scope(next);
        const wasHidden=root.hidden;
        const home=!$('work-panel').hidden&&next.channel.dataAdapter==='platform';
        const incoming=new URLSearchParams(location.search).get('desk');
        current=next;links=Shell.routes(current);
        if(home){
            const label=roundTitle(next.round);
            $('work-title').textContent=label;
            $('work-title').setAttribute('aria-label',label);
        }
        root.hidden=!home;
        if(agenda.open)agenda.close();
        if(home)setupPicker(event.detail.rounds||[],current);
        placeAgenda();
        $('work-panel').classList.toggle('has-round-desk',home);
        if(switched){
            search.value='';lookup=false;selected=incoming||'vendors';selectedByHand=!!incoming;
            $('work-panel').scrollTop=0;blank();
        }
        if(!home){paintInbox(null);return;}
        if(incoming&&incoming!==selected){selected=incoming;selectedByHand=true;paintResults(false);}
        $('desk-directory').href=href('vendors');
        renderActions(snapshot?.phase||current.round.phase);
        if(wasHidden&&inboxValue)paintInbox(inboxValue);
        refreshInbox(wasHidden);
    });
    document.addEventListener('creo:operator-reset',()=>{
        current=null;inboxVersion++;reading=false;inboxValue=null;inboxLoaded=0;root.hidden=true;placeAgenda();
        $('work-panel').classList.remove('has-round-desk');
        actionMarkup='';$('desk-actions').replaceChildren();search.value='';paintInbox(null);blank();
    });
    document.addEventListener('creo:operator-summary',event=>{
        const {key,desk,failed}=event.detail;
        if(!current||scope(current)!==key||root.hidden)return;
        if(failed||!desk){
            blank();results.setAttribute('aria-busy','false');results.innerHTML='<p class="desk-empty">회차를 다시 조회해 주세요.</p>';return;
        }
        shownAt=Date.now();$('desk-time').textContent=time(shownAt)+' 기준';
        if(snapshot&&JSON.stringify(snapshot)===JSON.stringify(desk))return;
        const previousPhase=snapshot?.phase;
        snapshot=desk;index=D.compile(desk);
        if(!selectedByHand&&!search.value.trim()&&previousPhase!==desk.phase)selected='vendors';
        if(desk.phase!==current.round.phase){
            $('work-badge').dataset.active=String(desk.phase==='live');
            $('work-badge').textContent=desk.phase==='live'?'경매 진행 중':desk.phase==='finished'?'방송 종료':'방송 준비';
        }
        renderMetrics(desk);renderActions(desk.phase);paintResults();
    });
    function reconcile(){
        if(root.hidden||!current||document.hidden)return;
        refreshInbox();
        if(shownAt&&Date.now()-shownAt>=45000)document.dispatchEvent(new CustomEvent('creo:desk-refresh'));
    }
    setInterval(reconcile,50000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshInbox();});
    window.addEventListener('focus',()=>refreshInbox());
});
