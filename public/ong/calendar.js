'use strict';
(function(scope){
 const u=scope.OngMobile;if(!u)return;
 const {ic,e,chevron,cell,map}=u;
 const weekdays='일월화수목금토'.split('');
 const bands={national:'104432443',rtb:'105217754'};
 const byMonth=s=>s.slice(0,7);
 const tag=d=>d.date.replaceAll('-','');
 const label=d=>[d.name,d.edition,d.day,d.time].filter(Boolean).join(' ');
 const formal=ym=>ym.slice(0,4)+'년 '+Number(ym.slice(5))+'월';
 const plain=text=>String(text).replace(/[\r\n\\;,]/g,' ').trim();
 function saveDate(d,host){
   // Never invent an event time. Use an all-day event when no hour is public.
   const date=tag(d),stamp=new Date().toISOString().slice(0,19).replace(/[-:]/g,'')+'Z';
   const timed=['national','rtb'].includes(d.brand)&&d.time==='밤 8시';
   const summary=[d.name,d.edition].filter(Boolean).join(' ');
   const file=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Ongdong2//Live//KO','BEGIN:VEVENT',
     'UID:'+d.brand+'-'+date+'@ongdong2','DTSTAMP:'+stamp,timed?'DTSTART:'+date+'T110000Z':'DTSTART;VALUE=DATE:'+date,
     'SUMMARY:'+plain(summary),...(bands[d.brand]?['URL:https://www.band.us/band/'+bands[d.brand]]:[]),
     'END:VEVENT','END:VCALENDAR',''].join('\r\n');
   const a=document.createElement('a');
   a.href=URL.createObjectURL(new Blob([file],{type:'text/calendar;charset=utf-8'}));
   a.download=date+' '+plain(summary)+'.ics';host.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }
 const short={national:'전크자',rtb:'RTB',clab:'씨랩',other:'방송'};
 function monthGrid(key,months,month,list,active,todayKey){
   if(!months.length)return '<div class="cal-blank">'+u.spot('cal')+'예정된 방송이 없어요.</div>';
   const [year,m]=key.split('-').map(Number);
   const events=list.filter(v=>byMonth(v.date)===key);
   const offset=new Date(Date.UTC(year,m-1,1)).getUTCDay();
   const last=new Date(Date.UTC(year,m,0)).getUTCDate();
   let grid=map(weekdays,w=>'<span class="cal-week">'+w+'</span>')+'<span></span>'.repeat(offset);
   for(let i=1;i<=last;i++){
     const date=key+'-'+String(i).padStart(2,'0'),slots=events.filter(d=>d.date===date);
     const today=date===todayKey?' aria-current="date"':'';
     if(!slots.length){grid+='<span'+today+'>'+i+'</span>';continue}
     const name=slots.map(s=>[s.day||u.day(s.date),s.name,s.edition].filter(Boolean).join(' ')).join(', ');
     grid+='<button type="button" class="cal-day cal-'+slots[0].brand+'" data-on="'+date+'" aria-label="'+e(name)+'"'+today+
       ' aria-pressed="'+(active===date)+'">'+i+'<span class="cal-marks">'+
       (slots.length===1?e(short[slots[0].brand]||'방송'):slots.length+'회')+'</span></button>';
   }
   return '<div class="cal-month"><button type="button" data-shift="-1" aria-label="이전 방송 월"'+(month===0?' disabled':'')+'>'+ic('back',19)+'</button>'+
     '<h3 aria-live="polite">'+formal(key)+'</h3><button type="button" data-shift="1" aria-label="다음 방송 월"'+
     (month===months.length-1?' disabled':'')+'>'+ic('right',19)+'</button></div>'+
     '<div class="cal-grid">'+grid+'</div>';
 }
 function shipping(host,rows,preferred,kst){
   const today=kst||new Date(Date.now()+9*3600000).toISOString().slice(0,10);
   const list=[],seen=new Set();
   for(const v of rows||[]){
     if(!/^\d{4}-\d{2}-\d{2}$/.test(v.date)||v.date<today||v.paused||v.ended||v.participationBlocked)continue;
     const id=v.channelId||v.id||'';
     const brand=v.kind==='national'||v.brand==='national'||/^national-cre/.test(id)?'national':
       /^rtb(?:$|-)/i.test(id)?'rtb':/^clab(?:$|-)/i.test(id)?'clab':'other';
     const name=brand==='national'?'전국크레자랑':brand==='other'?(u.roundName(v.name,v.date)||'방송'):short[brand];
     const edition=brand==='national'?[v.season?'시즌'+v.season:'',v.region&&!/대자랑|편$/.test(v.region)?v.region+'편':v.region].filter(Boolean).join(' '):'';
     const key=JSON.stringify([v.date,name,edition]);
     if(seen.has(key))continue;
     seen.add(key);list.push({date:v.date,day:u.day(v.date),name,brand,edition,opensOn:v.opensOn});
   }
   list.sort((a,b)=>a.date.localeCompare(b.date));
   const months=[...new Set(list.map(v=>byMonth(v.date)))];
   let active=list.find(v=>v.date===preferred)?.date||list[0]?.date;
   if(!active){host.innerHTML='<div class="cal-blank">'+u.spot('cal')+'예정된 방송이 없어요.</div>';return}
   let month=months.indexOf(byMonth(active));
   const $=s=>host.querySelector(s);
   host.innerHTML='<div class="send-grid"></div><div class="send-caption" aria-live="polite"></div><div class="send-route"></div>';
   scope.CreoDodosiInbound.render($('.send-route'),u);
   function render(focus){
     const matches=list.filter(v=>v.date===active);
     $('.send-grid').innerHTML=monthGrid(months[month],months,month,list,active,today);
     $('.send-caption').innerHTML=map(matches,d=>'<div><span>'+e(d.day)+'</span><strong>'+e(d.edition||d.name)+'</strong></div>')+
       (matches[0]?.opensOn?'<small>'+e(u.day(matches[0].opensOn))+' 출품 시작</small>':'');
     if(focus)$('[data-on="'+active+'"]')?.focus({preventScroll:true});
   }
   $('.send-grid').onclick=ev=>{
     const b=ev.target.closest('button');
     if(!b||b.disabled)return;
     if(b.dataset.on)active=b.dataset.on;
     else if(b.dataset.shift){
       const index=month+Number(b.dataset.shift);if(!months[index])return;
       month=index;active=list.find(d=>byMonth(d.date)===months[index]).date;
     }else return;
     render(true);
   };
   render(false);
 }
 function open(host,data,history,upcoming){
   const list=(data?.events||[]).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d.date)&&['national','rtb','clab'].includes(d.brand));
   const months=[...new Set(list.map(d=>byMonth(d.date)))];
   let month=0,active='',shown=!!upcoming;
   const $=s=>host.querySelector(s);
   const resetScroll=()=>{host.closest('.sheet-main').scrollTop=0};
   const isCurrent=node=>node?.isConnected&&!!node.closest('dialog[open]');
   function monthView(){
     const key=months[month],events=list.filter(v=>byMonth(v.date)===key);
     return monthGrid(key,months,month,list,active,data.today)+'<div class="cal-events">'+
       map(events,d=>{
         const day=new Date(d.date+'T00:00:00Z').getUTCDay(),date=Number(d.date.slice(8));
         return '<button type="button" class="cal-event cal-'+d.brand+'" data-event="'+list.indexOf(d)+'" data-when="'+d.date+
           '" aria-label="'+e(label(d))+' 포스터 보기"><span class="cal-short">'+date+'일<span>'+weekdays[day]+'</span></span>'+
           cell(e(d.name),e(d.edition||''))+(d.time?'<span class="cal-hour">'+e(d.time)+'</span>':'')+chevron+'</button>';
       })+'</div>';
   }
   function mark(date){
     active=date;host.querySelectorAll('[data-on]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.on===date?'true':'false'));
     host.querySelectorAll('[data-when]').forEach(b=>b.classList.toggle('current-event',b.dataset.when===date));
   }
   function render(focus){
     host.innerHTML='<div class="cal-switch" role="group" aria-label="달력 보기">'+
       '<button type="button" data-panel="mine" aria-pressed="'+!shown+'">내 낙찰</button>'+
       '<button type="button" data-panel="next" aria-pressed="'+shown+'">방송 일정</button></div>'+
       (shown?monthView():'<div class="cal-history">'+history+'</div>');
     resetScroll();if(active&&shown)mark(active);
     if(focus)$(focus)?.focus({preventScroll:true});
   }
   async function detail(d,index){
     const group=bands[d.brand],sub=[d.day,d.time].filter(Boolean).join(' ');
     const heading=[d.name,d.edition].filter(Boolean).join(' ');
     host.innerHTML='<div class="cal-detail"><button type="button" data-previous="'+index+'">'+ic('back',17)+'방송 일정</button>'+
       '<h3>'+e(heading)+'</h3><p>'+e(sub)+'</p>'+
       '<div class="cal-poster"><div class="kit-cover" aria-busy="true"><span role="status">포스터 준비 중</span></div><div class="kit-save" hidden></div></div>'+
       '<div class="cal-links"><button type="button" data-save="'+index+'">'+ic('cal',19)+'일정 저장</button>'+
       (group?'<a href="https://www.band.us/band/'+group+'" class="cta" target="_blank" rel="noopener noreferrer">밴드에서 보기</a>':'')+'</div></div>';
     const pane=$('.cal-detail');resetScroll();$('[data-previous]').focus({preventScroll:true});
     try{
       await import(u.base+'promo.js?v='+u.version);
       if(isCurrent(pane))await scope.OngPromo.mountPoster(pane,d,{name:heading},()=>isCurrent(pane));
     }catch{if(isCurrent(pane))$('.cal-poster').hidden=true}
   }
   host.onclick=ev=>{
     const b=ev.target.closest('button');
     if(!b||b.disabled||!host.contains(b))return;
     const {panel,shift,on,event,previous,save}=b.dataset;
     if(panel){
       if(shown===(panel==='next'))return;
       shown=panel==='next';render('[data-panel="'+panel+'"]');
     }else if(shift){
       month+=Number(shift);active='';render('.cal-month button:not([disabled])');
     }else if(on){
       const matches=list.filter(d=>d.date===on);mark(on);
       if(matches.length===1)detail(matches[0],list.indexOf(matches[0]));
       else $('.current-event')?.focus();
     }else if(event!=null){
       mark(list[event].date);detail(list[event],event);
     }else if(previous!=null){
       render();const row=$('[data-event="'+previous+'"]');row?.focus({preventScroll:true});row?.scrollIntoView({block:'nearest'});
     }else if(save!=null)saveDate(list[save],host);
   };
   render();
 }
 scope.OngCalendar=Object.freeze({open,shipping});
})(window);
