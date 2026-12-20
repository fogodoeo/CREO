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
      .filter(p => p.sex === sex && (p.photoId || p.name?.trim()))
      .sort((a,b) => time(b) - time(a))
      .filter(p => {
        const signature = JSON.stringify([key(p.name),p.photoId,p.photoId2,key(p.morph)]);
        if (seen.has(signature)) return false;
        seen.add(signature);
        return true;
      });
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
    const rows = choices.map(p => {
      const row = doc.createElement('button');
      row.type = 'button';
      row.className = 'parent-picker-row';
      const images = doc.createElement('span');
      images.className = 'parent-picker-pics';
      const ids = [p.photoId,role === 'sire' && p.photoId2].filter(Boolean);
      for (const id of ids) {
        const src = thumbnail(id);
        if (!src) continue;
        const img = doc.createElement('img');
        img.alt = ''; img.loading = 'lazy'; img.src = src;
        img.onerror = () => img.remove();
        images.append(img);
      }
      const details = doc.createElement('span'), title = doc.createElement('strong');
      const code = /^(REF-|sheet-|\d{4}-\d{2}-\d{2}-\d+-(sire|dam)$)/i.test(p.code || '') ? '' : p.code;
      title.textContent = p.name || code || label;
      details.append(title);
      const sub = [p.name && code,p.morph,ids.length > 1 && '사진 2장'].filter(Boolean);
      if (sub.length) {
        const line = doc.createElement('small');
        line.textContent = sub.join(' · ');
        details.append(line);
      }
      row.append(images,details);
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
      links.forEach(url => URL.revokeObjectURL(url));
      dialog.remove();
    },{once:true});
    doc.body.append(dialog);
    dialog.showModal();
    return true;
  }
  root.CreoParentPicker = {open};
})(window);
