(function () {
  'use strict';
  let viewer;
  window.CreoVendorItemView = {
    render(container, buyers, data={}) {
      viewer ||= CreoCheckoutItemView.createViewer({document,origin:location.origin});
      const {escapeHtml:esc,money}=CreoCheckoutClient;
      container.querySelectorAll('[data-buyer-items]').forEach(list => {
        const buyer=buyers.find(row=>row.id===list.dataset.buyerItems);
        if(!buyer)return;
        list.innerHTML=buyer.items.map(item=>{
          const photos=CreoCheckoutItemView.pictures(item,location.origin);
          const thumb=photos.find(photo=>photo.group==='개체'&&photo.thumbnailUrl);
          const traits=CreoCheckoutItemView.traitSummary(item),refs=CreoCheckoutItemView.parentDetails(item),hasParents=refs.length>0,hasExtra=photos.some(p=>['동배','해츨링'].includes(p.group))||refs.some(p=>['sibling','hatchling','동배','해츨링'].includes(p.role));
          const label=photos.length?'개체'+(photos.some(photo=>photo.group!=='개체')?(hasExtra?'·혈통':'·부모'):'')+' 사진 보기':(hasExtra?'혈통 정보 보기':'부모 정보 보기');
          return `<div class="checkout-vendor-item">${thumb?`<button class="collection-thumb" type="button" data-item-photo="${esc(item.id)}" aria-label="${esc(item.name)} 사진 보기"><img src="${esc(thumb.thumbnailUrl)}" alt="" loading="lazy" width="60" height="60"></button>`:''}<div class="checkout-vendor-item-info"><b>${esc(CreoCheckoutItemView.itemTitle(item))}</b>${traits?`<p class="item-traits">${esc(traits)}</p>`:''}<strong>${money(item.soldAmount)}</strong>${photos.length||hasParents?`<button class="collection-photo-link" type="button" data-item-photo="${esc(item.id)}">${label}</button>`:''}</div></div>`;
        }).join('');
        list.querySelectorAll('.checkout-vendor-item-info').forEach((node,index)=>{
          if(data.vendor?.transferRestricted)return;
          const item=buyer.items[index];
          if(item.transferUnavailable){
            const help=document.createElement('p');
            help.className='item-traits';
            help.textContent='신고서 작성 전 운영자에게 낙찰 정보를 확인해 주세요.';
            node.append(help);return;
          }
          const link=document.createElement('a');
          link.className='collection-photo-link';
          link.href=CreoCheckoutClient.transferHref('vendor',item.id,data);
          link.textContent='양도 신고서 PDF';
          link.setAttribute('aria-label',item.name+' 양도 신고서 PDF');
          link.style.display='flex';link.style.minHeight='44px';link.style.alignItems='center';
          node.append(link);
        });
        list.querySelectorAll('[data-item-photo]').forEach(button=>button.onclick=()=>{
          const item=buyer.items.find(row=>row.id===button.dataset.itemPhoto);
          if(item)viewer.open(item,button);
        });
      });
    },
    isOpen() { return Boolean(document.querySelector('.checkout-photo-viewer[open]')); }
  };
})();
