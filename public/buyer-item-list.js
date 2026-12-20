(function(){
 'use strict';
 const observers=new WeakMap();
 function enhance(root){
  if(!root)return;
  function measure(){
   root.querySelectorAll('.buyer-compact-item').forEach(row=>{
    const info=row.querySelector('[data-item-copy]'),button=row.querySelector('[data-expand-item]');if(!info||!button)return;
    const file=row.querySelector('.collection-document-link');
    const expanded=info.dataset.expanded==='true';
    if(!file)info.dataset.expanded='false';
    const expandable=Boolean(file)||[...info.querySelectorAll('[data-compact-text]')].some(el=>el.scrollHeight>el.clientHeight+1||el.scrollWidth>el.clientWidth+1);
    const setState=open=>{
     info.dataset.expanded=String(open);
     if(file)file.hidden=!open;
     button.setAttribute('aria-expanded',String(open));
     button.textContent=open?'접기':'상세 보기';
     button.setAttribute('aria-label',info.querySelector('h2').textContent+' '+button.textContent+(file&&!open?(file.hasAttribute('data-unavailable')?', 낙찰 정보 확인 필요':', 양수 신고서 PDF 포함'):''));
    };
    setState(expanded&&expandable);button.hidden=!expandable;
    button.onclick=()=>setState(info.dataset.expanded!=='true');
   });
  }
  if(!observers.has(root)&&window.ResizeObserver){let width=-1;const observer=new ResizeObserver(entries=>{const next=entries[0].contentRect.width;if(next!==width){width=next;requestAnimationFrame(()=>enhance(root));}});observer.observe(root);observers.set(root,observer);}
  measure();document.fonts?.ready.then(measure);
 }
 window.CreoBuyerItemList={enhance};
 for(const id of ['collection-items','items'])enhance(document.getElementById(id));
})();
