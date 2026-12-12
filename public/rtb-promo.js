(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const draft = $('draft-body');
  const vendor = $('vendor');
  const commonGreeting = $('greeting').textContent;
  const names = [...vendor.options].slice(1).map(o => o.text).join(', ');
  const images = [...draft.querySelectorAll('img')];
  const posters = images.map(img => ({src:img.src, alt:img.alt}));
  const local = ['localhost','127.0.0.1','[::1]'].includes(location.hostname) || location.protocol === 'file:';
  const status = $('copy-status');
  const help = status.textContent;
  const title = $('draft-title').textContent;
  const controls = [$('copy-title-button'), $('copy-all'), $('copy-text'), vendor];
  const setStatus = (message, state='') => {
    status.textContent = message;
    status.dataset.state = state;
  };
  function updateGreeting(){
    $('greeting').textContent = vendor.value ? '안녕하세요, ' + vendor.value + '입니다.' : commonGreeting;
    $('copy-fallback').hidden = true;
    setStatus(help);
  }
  vendor.addEventListener('change', updateGreeting);
  updateGreeting();
  images.at(-1).alt = 'RTB 참여 업체 10곳 — '+names;

  // The preview is the source for both formats. Plain-text editors also get the logo roster.
  function plainBody(){
    return [...draft.children].map(p => {
      const image = p.querySelector('img');
      if(image) return image === images.at(-1) ? names : '';
      return [...p.childNodes].map(node => node.nodeName === 'BR' ? '\n' : node.textContent).join('');
    }).filter(Boolean).join('\n\n');
  }
  function formattedBody(sources){
    const content = draft.cloneNode(true);
    let index = 0;
    for(const p of content.children){
      const img = p.querySelector('img');
      p.setAttribute('align','center');
      if(img){
        p.style.cssText = 'text-align:center;margin:20px 0';
        img.src = sources[index++];
        img.style.cssText = 'width:500px;max-width:100%;height:auto';
      } else {
        const size = {hook:24,headline:20,signature:16}[p.className] || 18;
        const font = "NanumSquareNeo,'나눔스퀘어 네오',sans-serif";
        p.style.cssText = `text-align:center;font-family:${font};line-height:1.75;margin:0 0 16px;word-break:keep-all;overflow-wrap:anywhere`;
        const span = document.createElement('span');
        span.style.cssText = `font-family:${font};font-size:${size}px;font-weight:${size===18?400:700}`;
        span.append(...p.childNodes);
        p.append(span);
      }
      p.removeAttribute('id');
      p.removeAttribute('class');
    }
    return content.innerHTML;
  }
  // A cafe reader cannot resolve localhost. Keep the original PNGs inside the local clipboard.
  async function embeddedPNG(src){
    if(src.startsWith('data:image/png;base64,')) return src;
    const response = await fetch(src);
    if(!response.ok) throw Error('poster');
    const bytes = await response.arrayBuffer();
    if(window.CreoPromoImageBundle.extension(new Uint8Array(bytes)) !== 'png') throw Error('poster');
    return new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(new Blob([bytes],{type:'image/png'}));
    });
  }
  let cachedSources;
  async function sources(){
    if(!local) return posters.map(p=>p.src);
    cachedSources ??= Promise.all(posters.map(p=>embeddedPNG(p.src)))
      .catch(error=>{cachedSources=null;throw error;});
    return cachedSources;
  }
  function legacyWrite(text,html){
    let written = false;
    const onCopy = event => {
      if(!event.clipboardData) return;
      event.clipboardData.setData('text/plain',text);
      if(html) event.clipboardData.setData('text/html',html);
      event.preventDefault();
      written = true;
    };
    document.addEventListener('copy',onCopy);
    try { return document.execCommand('copy') && written; }
    finally { document.removeEventListener('copy',onCopy); }
  }
  async function copy(kind){
    const rich = kind === 'post';
    const text = kind === 'title' ? title : plainBody();
    const trigger = document.activeElement;
    controls.forEach(el=>el.disabled=true);
    $('copy-fallback').hidden=true;
    setStatus(rich?'본문과 포스터를 준비하고 있어요.':'복사하고 있어요.');
    try {
      if(rich){
        // Pass the promise during the click so Safari keeps the user gesture.
        const html = sources().then(formattedBody);
        if(navigator.clipboard?.write && window.ClipboardItem){
          try {
            await navigator.clipboard.write([new ClipboardItem({
              'text/html':html.then(value=>new Blob([value],{type:'text/html'})),
              'text/plain':new Blob([text],{type:'text/plain'})
            })]);
          } catch(error) {
            if(!legacyWrite(text,await html)) throw error;
          }
        } else if(!legacyWrite(text,await html)) throw Error('clipboard');
      } else {
        try { await navigator.clipboard.writeText(text); }
        catch(error){ if(!legacyWrite(text)) throw error; }
      }
      setStatus(rich?'본문과 포스터 3장을 복사했어요. 붙여넣은 뒤 사진을 확인하세요.':
        kind==='title'?'제목을 복사했어요.':'본문의 글만 복사했어요.','done');
    } catch {
      $('copy-fallback').value = text;
      $('copy-fallback').hidden = false;
      if(rich) $('downloads').open = true;
      setStatus(rich?'서식을 복사하지 못했어요. 아래 글을 복사하고 포스터를 첨부하세요.':'아래에서 선택된 글을 직접 복사하세요.','error');
    } finally {
      controls.forEach(el=>el.disabled=false);
      if($('copy-fallback').hidden) trigger?.focus({preventScroll:true});
      else { $('copy-fallback').focus(); $('copy-fallback').select(); }
    }
  }
  $('copy-title-button').onclick=()=>copy('title');
  $('copy-all').onclick=()=>copy('post');
  $('copy-text').onclick=()=>copy('plain');
  posters.forEach(({src,alt},i)=>{
    const a = document.createElement('a');
    a.href = src;
    a.download = '0'+(i+1)+'_'+alt+'.png';
    a.textContent = '0'+(i+1)+'  '+alt+' 받기';
    $('originals').append(a);
  });
  $('save-bundle').onclick=async()=>{
    const message = $('download-status');
    const controller = new AbortController();
    const timeout = setTimeout(()=>controller.abort(),45000);
    $('save-bundle').disabled=true;
    message.dataset.state='';
    message.textContent='원고와 포스터를 묶고 있어요.';
    try {
      const {blob}=await window.CreoPromoImageBundle.prepare(posters,{
        text:title+'\n\n'+plainBody(),signal:controller.signal,bandGuide:'RTB 밴드 초대 링크 '+draft.querySelector('.invite a').href
      });
      const link=document.createElement('a');
      link.href=URL.createObjectURL(blob);
      link.download='RTB_첫방송_홍보원고와_포스터.zip';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      message.textContent='압축을 풀면 원고와 번호순으로 정리된 포스터 3장이 있어요.';
    } catch {
      message.dataset.state='error';
      message.textContent='파일을 묶지 못했어요. 다시 시도하거나 아래에서 한 장씩 받아 주세요.';
    } finally { clearTimeout(timeout); $('save-bundle').disabled=false; }
  };
})();
