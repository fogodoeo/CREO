(() => {
  'use strict';
  // Load the official postcode SDK in a clean page, only after a tap. Pass
  // neither the order URL, existing address, name, nor phone to the lookup.
  function open(input) {
    if (!input || input.disabled || document.querySelector('.tf-address-dialog')) return;
    const dialog=document.createElement('dialog');
    dialog.className='tf-address-dialog';
    dialog.setAttribute('aria-label','신고용 주소 검색');
    dialog.innerHTML='<div><strong>주소 검색</strong><button type="button">닫기</button></div>'+
      '<p role="status">도로명과 건물 번호로 검색해 주세요.</p>'+
      '<iframe title="카카오 주소 검색" referrerpolicy="no-referrer"></iframe>';
    const frame=dialog.querySelector('iframe'),status=dialog.querySelector('p');
    const fallback=()=>{
      status.textContent='검색을 불러오지 못했어요. 닫고 주소를 직접 입력할 수 있어요.';
      frame.hidden=true;
    };
    const timer=setTimeout(fallback,12000);
    function receive(event) {
      if (event.source!==frame.contentWindow || event.origin!==location.origin || !dialog.open) return;
      const result=event.data;
      if (result?.type==='address-lookup-ready') {
        clearTimeout(timer);
        frame.hidden=false;
        status.textContent='주소를 고른 뒤 동·호수를 추가하세요.';
      } else if (result?.type==='address-lookup-error') {
        clearTimeout(timer);
        fallback();
      } else if (result?.type==='address-selected' && typeof result.address==='string') {
        const value=result.address.trim();
        if (!input.isConnected || input.disabled || !value || value.length>100 || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(value)) return;
        input.value=value+' ';
        input.dispatchEvent(new Event('input',{bubbles:true}));
        dialog.close();
        input.focus();
        input.setSelectionRange(input.value.length,input.value.length);
      }
    }
    const close=()=>dialog.close();
    dialog.querySelector('button').onclick=close;
    dialog.onclose=()=>{
      clearTimeout(timer);
      window.removeEventListener('message',receive);
      window.removeEventListener('pagehide',close);
      dialog.remove();
    };
    window.addEventListener('message',receive);
    window.addEventListener('pagehide',close,{once:true});
    document.body.append(dialog);
    dialog.showModal();
    frame.src='/transfer-postcode.html?v=20261220-1';
  }
  window.CreoTransferAddress={open};
})();
