(function (root) {
  'use strict';
  const key = text => String(text || '').normalize('NFC').toLowerCase().replace(/\s/g, '');
  const time = p => Number(p.updatedAt) || Date.parse(p.updatedAt) || 0;
  // The caller passes its signed-in profile's parents, across all its events.
  function candidates(role, parents) {
    if (!['sire','dam'].includes(role)) return [];
    const sex = role === 'sire' ? 'male' : 'female';
    const seen = new Set();
    return [...parents].reverse()
      .filter(p => p?.sex === sex && (p.photoId || p.name?.trim()))
      .sort((a,b) => time(b) - time(a))
      .filter(p => {
        const signature = JSON.stringify([key(p.name),p.photoId||'',p.photoId2||'',key(p.morph)]);
        if (seen.has(signature)) return false;
        seen.add(signature);
        return true;
      });
  }
  function thumbnails(media) {
    const photos = new Map(media.map(m => [m.id,m]));
    const links = new Map();
    function thumbnail(id) {
      if (links.has(id)) return links.get(id);
      const m = photos.get(id);
      if (!m) return '';
      if (m.thumbnailUrl || m.url) {
        try {
          const url = new URL(m.thumbnailUrl || m.url,location.origin);
          if (url.origin === location.origin || (url.protocol === 'https:' && url.hostname.endsWith('.supabase.co'))) return url.href;
        } catch {}
      } else if ((m.thumb || m.blob) instanceof Blob) {
        links.set(id,URL.createObjectURL(m.thumb || m.blob));
        return links.get(id);
      }
      return '';
    }
    return {thumbnail, clear(){for(const url of links.values())URL.revokeObjectURL(url);links.clear();}};
  }
  const codeOf = p => /^(REF-|sheet-|\d{4}-\d{2}-\d{2}-\d+-(sire|dam)$)/i.test(p.code||'')?'':p.code||'';
  function fillChoice(row,p,role,thumbnail){
    const doc=row.ownerDocument;
    const images = doc.createElement('span');
    images.className = 'parent-picker-pics';
    const ids = [p.photoId,role==='sire'&&p.photoId2].filter(Boolean);
    for(const id of ids){
      const src=thumbnail(id);if(!src)continue;
      const img=doc.createElement('img');
      img.alt='';img.loading='lazy';img.decoding='async';img.src=src;
      img.onerror=()=>img.remove();images.append(img);
    }
    const details=doc.createElement('span'),title=doc.createElement('strong'),code=codeOf(p);
    title.textContent=p.name||code||(role==='sire'?'부개체':'모개체');
    details.append(title);
    const sub=[p.name&&code,p.morph,ids.length>1&&'사진 2장'].filter(Boolean);
    if(sub.length){
      const line=doc.createElement('small');line.textContent=sub.join(' · ');details.append(line);
    }
    row.append(images,details);
  }
  function open({role,parents=[],media=[],trigger,onPick,onUpload}) {
    const choices = candidates(role,parents);
    if (!choices.length) return false;
    const doc = trigger.ownerDocument;
    if (doc.querySelector('.entry-parent-picker[open]')) return true;
    const dialog = doc.createElement('dialog');
    dialog.className = 'entry-parent-picker';
    dialog.setAttribute('aria-labelledby','parent-picker-heading');
    const label = role === 'sire' ? '부개체' : '모개체';
    dialog.innerHTML = `<header><h2 id="parent-picker-heading">${label} 선택</h2>
      <button type="button" aria-label="닫기" autofocus>×</button></header>
      <input type="search" aria-label="${label} 검색" placeholder="이름·관리번호 검색" autocomplete="off">
      <div class="parent-picker-results"></div>
      <footer><button type="button">＋ 새 사진 올리기</button></footer>`;
    const list = dialog.querySelector('.parent-picker-results');
    const search = dialog.querySelector('input');
    const {thumbnail,clear}=thumbnails(media);
    const rows = choices.map(p => {
      const row = doc.createElement('button');
      row.type = 'button';
      row.className = 'parent-picker-row';
      fillChoice(row,p,role,thumbnail);
      row.onclick = () => { dialog.close(); onPick(p); };
      list.append(row);
      return {row,text:key([p.name,p.morph,p.code].join(' '))};
    });
    const empty = doc.createElement('p');
    empty.setAttribute('role','status'); empty.hidden = true; empty.textContent = '검색 결과가 없어요.';
    list.append(empty);
    search.hidden = choices.length <= 5;
    search.oninput = () => {
      const q = key(search.value);
      for (const {row,text} of rows) row.hidden = !text.includes(q);
      list.scrollTop = 0; empty.hidden = rows.some(({row}) => !row.hidden);
    };
    dialog.querySelector('header button').onclick = () => dialog.close();
    dialog.querySelector('footer button').onclick = () => { dialog.close(); onUpload(); };
    dialog.addEventListener('close',() => {
      clear();
      dialog.remove();
    },{once:true});
    doc.body.append(dialog);
    dialog.showModal();
    return true;
  }
  const initial=text=>Array.from(text,c=>{
    const v=c.charCodeAt(0)-0xac00;
    return v>=0&&v<11172?'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[Math.floor(v/588)]:c;
  }).join('');
  let nextList=0;
  // A typed name remains free text. Only an explicit selection links media.
  function bindName({input,role,source,isCurrent,onPick}){
    if(!input||input.disabled||input.readOnly||!['sire','dam'].includes(role))return;
    const anchor=input.closest('.entry-photo-row')||input.closest('label')||input;
    const doc=input.ownerDocument,label=role==='sire'?'부개체':'모개체';
    const id='saved-parent-'+(++nextList);
    let list,cache,all=[],rows=[],active=-1,shown=0,composing=false;
    input.placeholder='이름 입력·불러오기';
    input.setAttribute('role','combobox');
    input.setAttribute('aria-autocomplete','list');
    input.setAttribute('aria-expanded','false');
    const viewport=doc.defaultView?.visualViewport;
    function reveal(){
      if(!list||!input.isConnected||doc.activeElement!==input)return;
      const scroller=input.closest('.bulk-scroll,.entry-step-scroll,.assigned-fields')||input.closest('.ong-native');
      const bounds=scroller?.getBoundingClientRect(),top=input.getBoundingClientRect().top;
      if(!bounds)return;
      const bottom=Math.min(bounds.bottom,viewport?viewport.offsetTop+viewport.height:Infinity);
      const room=top-Math.max(bounds.top,viewport?.offsetTop||0)-8;
      const extra=list.getBoundingClientRect().bottom+10-bottom;
      if(room>0&&extra>0)scroller.scrollTop+=Math.ceil(Math.min(room,extra));
    }
    input.setAttribute('enterkeyhint','done');
    function reset(){
      viewport?.removeEventListener('resize',reveal);
      active=-1;
      input.removeAttribute('aria-activedescendant');
      input.removeAttribute('aria-controls');
      input.setAttribute('aria-expanded','false');
      list?.remove();list=null;cache?.clear();cache=null;
      rows=[];all=[];shown=0;
    }
    function pick(index){
      const choice=rows[index]?.parent;
      if(!choice||!list||!input.isConnected||!isCurrent())return reset();
      const {ownerId,parents,media}=source();
      reset();
      if(!ownerId||choice.vendorId!==ownerId||!parents.includes(choice))return;
      input.blur?.();onPick(choice,media);
    }
    function more(){
      const end=Math.min(shown+14,rows.length);
      const group=doc.createDocumentFragment();
      for(;shown<end;shown++){
        const index=shown,choice=rows[index];
        const option=doc.createElement('div');
        option.className='parent-picker-row';option.id=id+'-'+index;
        option.setAttribute('role','option');option.setAttribute('aria-selected','false');
        option.setAttribute('aria-posinset',String(index+1));option.setAttribute('aria-setsize',String(rows.length));
        fillChoice(option,choice.parent,role,cache.thumbnail);
        option.onmousedown=e=>e.preventDefault();
        option.onclick=e=>{e.stopPropagation();pick(index)};
        group.append(option);
      }
      list.append(group);
    }
    function draw(){
      if(!isCurrent()||input.disabled||input.readOnly)return reset();
      if(!cache){
        const {parents=[],media=[],ownerId}=source();
        if(!ownerId)return;
        all=candidates(role,parents.filter(p=>p.vendorId===ownerId&&p.name?.trim())).map(parent=>{
          const name=key(parent.name);
          return {parent,name,initial:initial(name),code:key(codeOf(parent))};
        });
        if(!all.length)return;
        cache=thumbnails(media);
      }
      const q=key(input.value),byInitial=/^[ㄱ-ㅎ]+$/.test(q);
      rows=q?all.filter(v=>v.name.includes(q)||v.code.includes(q)||byInitial&&v.initial.includes(q)):all;
      active=-1;shown=0;
      input.removeAttribute('aria-activedescendant');
      if(!rows.length){
        list?.remove();list=null;input.removeAttribute('aria-controls');input.setAttribute('aria-expanded','false');return;
      }
      if(!list){
        list=doc.createElement('div');
        list.id=id;list.className='od-parent-matches';
        list.setAttribute('role','listbox');list.setAttribute('aria-label','등록한 '+label);
        list.onscroll=()=>{if(list&&shown<rows.length&&list.scrollTop+list.clientHeight>=list.scrollHeight-64)more()};
        anchor.after(list);input.setAttribute('aria-controls',id);input.setAttribute('aria-expanded','true');
        viewport?.addEventListener('resize',reveal);
        doc.defaultView?.requestAnimationFrame?.(reveal);
      }
      list.replaceChildren();more();list.scrollTop=0;
    }
    input.addEventListener('focus',draw);
    input.addEventListener('click',()=>{if(!list)draw()});
    input.addEventListener('input',draw);
    input.addEventListener('compositionstart',()=>{composing=true});
    input.addEventListener('compositionend',()=>{composing=false;if(doc.activeElement===input)draw()});
    input.addEventListener('blur',()=>{composing=false;reset()});
    input.addEventListener('keydown',event=>{
      if(event.isComposing||composing||event.keyCode===229)return;
      if(!list&&event.key==='ArrowDown')draw();
      if(!list||!['ArrowDown','ArrowUp','Enter','Escape'].includes(event.key))return;
      event.preventDefault();event.stopPropagation();
      if(event.key==='Escape')return reset();
      if(event.key==='Enter'){
        if(active>=0)return pick(active);
        reset();input.blur?.();return;
      }
      list.children[active]?.setAttribute('aria-selected','false');
      active=Math.max(0,Math.min(rows.length-1,active+(event.key==='ArrowDown'?1:-1)));
      if(active>=shown)more();
      const row=list.children[active];
      row.setAttribute('aria-selected','true');input.setAttribute('aria-activedescendant',row.id);
      row.scrollIntoView?.({block:'nearest'});
    });
    return reset;
  }
  root.CreoParentPicker = {open,bindName};
})(window);
