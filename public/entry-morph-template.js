(function (root, factory) {
  'use strict';
  const api = factory(typeof module === 'object' && module.exports ? require('./entry-note-policy') : root.EntryNotePolicy);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CreoMorphTemplate = api;
})(typeof globalThis === 'object' ? globalThis : this, function (Note) {
  'use strict';
  const combos = ['릴리화이트', '카푸치노', '세이블', '프라푸치노', '파이드'];
  const comboLabel = name => name === '릴리화이트' ? '릴리' : name;
  const traits = ['아잔틱', '초초'];
  const states = [['', '선택 안 함'], ['het100', '헷100'], ['het66', '헷66'], ['het50', '헷50'], ['visual', '발현'], ['unknown', '미확인']];
  const empty = () => ({ combos: [], traits: { 아잔틱: '', 초초: '' }, extra: '' });
  const STANDARD = 'rtb-v1';
  const phrase = (name, status) => status === 'visual' ? name : status === 'unknown' ? name + ' 미확인' : ({het100:'헷100',het66:'헷66',het50:'헷50'}[status] || '') + ' ' + name;
  function format(value, standard = STANDARD) {
    const recessives = traits.filter(name => states.some(([key]) => key && key === value.traits?.[name]))
      .map(name => phrase(name, value.traits[name]));
    const additions = combos.filter(name => value.combos?.includes(name)).map(comboLabel);
    if (standard === STANDARD) return [...recessives, ...additions, String(value.extra || '').trim()].filter(Boolean).join(' ') || (value.omitted ? '' : '노말');
    return [...additions, ...recessives, String(value.extra || '').trim()].filter(Boolean).join(' / ') || '노말';
  }
  const labels = new Map();
  for (const name of combos) {
    labels.set(name, { name });
    labels.set(comboLabel(name), { name });
  }
  for (const name of traits) for (const [key] of states) {
    if (key) labels.set(phrase(name, key), { name, key });
  }
  // A probability belongs to the next locus, and 미확인 to the preceding one.
  // Never bind across a legacy separator or accept duplicate loci.
  function parse(text, standard = STANDARD) {
    const result = empty();
    if (!String(text || '').trim() || String(text).trim()==='노말') return result;
    for (const part of String(text).split(' / ')) {
      const words = standard === STANDARD ? part.trim().split(/\s+/) : [part];
      for (let i = 0; i < words.length; i++) {
        const pair = i + 1 < words.length && labels.get(words[i] + ' ' + words[i + 1]);
        const label = pair || labels.get(words[i]);
        if (!label) return null;
        if (pair) i++;
        if (label.key) {
          if (result.traits[label.name]) return null;
          result.traits[label.name] = label.key;
        } else {
          if (result.combos.includes(label.name)) return null;
          result.combos.push(label.name);
        }
      }
    }
    return result;
  }
  function validate(value, standard = null) {
    const text = format(value, standard), extra = String(value.extra || '').trim();
    if (!text) return '모프 또는 헷 정보를 선택해 주세요.';
    if (/[\r\n]/.test(extra)) return '기타 모프는 한 줄로 입력해 주세요.';
    if (/[\x00-\x1f|<>]/.test(extra) || extra.includes(' / ')) return '모프 이름만 입력해 주세요.';
    if (traits.some(name => extra.includes(name)) || combos.some(name => extra.includes(name)) || /^(릴리|카푸|노말)$/.test(extra) || /헷|het(?:\b|(?=\d))/i.test(extra)) return '모프와 헷은 위 선택 항목을 이용해 주세요.';
    if (text.length > 60) return '모프는 합쳐서 60자까지 입력할 수 있어요.';
    return '';
  }
  function selection(value) {
    if (!value || value.version !== 1 || !Array.isArray(value.combos) || !value.traits || typeof value.traits !== 'object') return null;
    if (Object.keys(value).some(key=>!['version','combos','traits','omitted','extra'].includes(key)) || Object.keys(value.traits).some(name=>!traits.includes(name))) return null;
    if (value.combos.some(name=>!combos.includes(name)) || new Set(value.combos).size!==value.combos.length) return null;
    if (traits.some(name=>!states.some(([key])=>key===value.traits[name]))) return null;
    // Historical v1 selections without traits represent 노말. Only the new
    // explicit omission can skip the morph line, never a malformed selection.
    if (Object.hasOwn(value,'extra') && (typeof value.extra!=='string' || value.extra.length>60 || validate(value,STANDARD))) return null;
    const extra=value.extra?.trim();
    if (Object.hasOwn(value,'omitted') && (value.omitted!==true || value.combos.length || extra || traits.some(name=>value.traits[name]))) return null;
    return {version:1,combos:combos.filter(name=>value.combos.includes(name)),traits:Object.fromEntries(traits.map(name=>[name,value.traits[name]])),...(extra?{extra}:{}),...(value.omitted?{omitted:true}:{})};
  }
  function editorSelection(value, normal=false) {
    const extra=value.extra?.trim();
    const omit=!normal && !extra && !value.combos.length && !traits.some(name=>value.traits[name]);
    return selection({version:1,combos:value.combos,traits:value.traits,...(extra?{extra}:{}),...(omit?{omitted:true}:{})});
  }
  // Import suggestions are never confirmed automatically. Unbound percentages,
  // duplicate loci and unsupported text remain visible for vendor review.
  function suggest(text, standard = STANDARD) {
    const result=empty();
    if(!String(text||'').trim()||String(text).trim()==='노말')return result;
    const parts=String(text).normalize('NFKC').split(/\s*[/,+·]\s*/);
    if(standard===STANDARD){
      const exact=parse(parts.join(' / '));
      if(exact)return exact;
    }
    for(const raw of parts){
      const part=raw.replace(/\s+/g,'').toLowerCase();
      const combo=combos.find(name=>name.toLowerCase()===part||comboLabel(name)===part);
      if(combo){if(result.combos.includes(combo))return null;result.combos.push(combo);continue;}
      const names=traits.filter(name=>part.includes(name));if(names.length!==1)return null;
      const name=names[0],rest=part.replace(name,'');if(result.traits[name])return null;
      if(rest===''||rest==='발현'){result.traits[name]='visual';continue;}
      if(rest==='미확인'){result.traits[name]='unknown';continue;}
      const token=rest.replace(/가능|possible|poss\.?/g,'').replace(/het/g,'헷');
      const match=/^(?:(100|66|50)%?헷|헷(100|66|50)%?)$/.exec(token);
      if(!match || (rest!==token&&/가능|possible|poss/.test(rest)&&String(match[1]||match[2])==='100'))return null;
      result.traits[name]='het'+(match[1]||match[2]);
    }
    return result;
  }
  function submissionError(entry) {
    const value=selection(entry?.morphSelection);
    if(!value)return '모프·헷 선택값을 확인해 주세요. 기존 문구는 확인 후 제출할 수 있어요.';
    const note=Note.validate(entry.note,undefined,Note.RTB_LIMITS);if(!note.valid)return note.message;
    const compactNote=String(entry.note||'').replace(/\s/g,'');
    if(!value.omitted && (/헷|het(?:\b|(?=\d))/i.test(compactNote) || [...traits,...combos].some(name=>compactNote.includes(name))))return '모프·헷 정보를 비고에 직접 쓰려면 위에서 ‘비고만 표시’를 눌러 주세요.';
    return '';
  }
  function broadcastCopy(entry) {
    const value=selection(entry.morphSelection),morph=value?format(value):String(entry.morph||'').trim();
    return {morph,traits:[({male:'수컷',female:'암컷',unknown:'미구분'})[entry.sex]||'',entry.weight?Number(entry.weight)+'g':'',entry.hatchDate?String(entry.hatchDate).slice(2).replace(/-/g,'.'):''].filter(Boolean),note:value?Note.inspect(entry.note,Note.RTB_LIMITS).text.trim():String(entry.note||'').trim()};
  }
  function bind(input, host, options={}) {
    if (!input || !host) return;
    const doc=input.ownerDocument, toggle=doc.getElementById('entry-morph-mode'), result=doc.getElementById('entry-morph-result');
    const strict=options.standard===STANDARD, original=input.value, saved=selection(options.selection)||(strict&&!original.trim()?editorSelection(empty()):null);
    const standard=options.standard||null;
    // Free-form entries store only the displayed text. Reopen a custom suffix
    // only when the controls can reproduce that text without changing it.
    const editorValue=text=>{
      const known=suggest(text,standard);
      if(known||strict)return known;
      const parts=text.split(' / '),extra=parts.pop(),base=parse(parts.join(' / '),null);
      if(!base||!extra)return null;
      const next={...base,extra};
      return !validate(next,standard)&&format(next,standard)===text?next:null;
    };
    const suggested=editorValue(original);
    let value=saved||suggested||empty(), manual=!strict&&suggested===null, applying=false;
    if(strict){input.morphSelection=saved;if(saved)input.value=format(saved);toggle.hidden=true;input.readOnly=true;}
    const choices=['visual','het100','het66','het50'].map(status=>states.find(([key])=>key===status));
    host.classList.toggle('morph-three-rows',strict);
    const traitGroup=name=>`<fieldset class="morph-tap-group">
      <legend class="sr-only">${name}</legend>
      <div class="morph-tap-options">${choices.map(([key,label])=>`<button type="button" class="morph-state-button" data-morph-trait="${name}" data-morph-state="${key}" aria-label="${name} ${label}" aria-pressed="false"><span>${key==='visual'?name:label}</span></button>`).join('')}</div>
    </fieldset>`;
    const comboChip=name=>`<label class="morph-chip"><input type="checkbox" aria-label="${name}" data-morph-combo="${name}"><span>${name==='카푸치노'?'카푸':comboLabel(name)}</span></label>`;
    const actions=strict?`<button type="button" class="morph-state-button" id="entry-morph-normal" aria-pressed="false">노말</button>
      <button type="button" class="text-button" id="entry-morph-reset">비고만 표시</button>`:'';
    host.innerHTML=`<div class="morph-tap-traits">${traits.map(traitGroup).join('')}</div>
      <fieldset class="morph-combo-group" aria-label="${strict?'모프 복수 선택, 노말은 단독 선택':'모프 복수 선택'}">
        <div class="morph-inline-combos">${combos.map(comboChip).join('')}<label class="morph-chip"><input type="checkbox" id="entry-morph-other" aria-controls="entry-morph-extra"><span>기타</span></label></div>
        <input type="text" id="entry-morph-extra" aria-label="기타 모프" aria-describedby="morph-inline-error" autocomplete="off" maxlength="60" placeholder="기타 모프 입력" hidden>
        ${actions?'<div class="morph-extra-actions">'+actions+'</div>':''}
      </fieldset>
      <p id="morph-legacy-hint" class="morph-inline-hint" hidden>선택 시 기존 모프가 변경돼요.</p><p id="morph-inline-error" class="inline-error" role="alert" hidden></p>`;
    const other=host.querySelector('#entry-morph-other'),extra=host.querySelector('#entry-morph-extra'),error=host.querySelector('#morph-inline-error');
    const setOther=enabled=>{
      other.checked=enabled;extra.hidden=!enabled;
      extra.value=enabled?value.extra||'':'';
      extra.removeAttribute('aria-invalid');error.hidden=true;
    };
    setOther(!!value.extra);
    input.checkMorph=()=>{
      if(!manual&&other.checked&&extra.getAttribute('aria-invalid')==='true'){extra.focus();return false;}
      return true;
    };
    if(strict&&original&&!saved){
      const review=doc.createElement('div');review.id='morph-source-review';review.className='morph-source-review';
      if(suggested){const button=doc.createElement('button');button.type='button';button.className='text-button';button.textContent='기존 정보를 선택값으로 적용';button.onclick=()=>apply(value,original.trim()==='노말');review.append(button);}
      else {const help=doc.createElement('p');help.textContent='모프를 다시 선택해 주세요.';review.append(help);}
      host.append(review);
    }
    const fill=()=>{
      if(strict){
        const omitted=input.morphSelection?.omitted===true;
        host.querySelector('#entry-morph-normal').setAttribute('aria-pressed',String(Boolean(input.morphSelection)&&input.value==='노말'));
        host.querySelector('#entry-morph-reset').hidden=omitted;
      }
      host.querySelectorAll('[data-morph-combo]').forEach(el=>el.checked=value.combos.includes(el.dataset.morphCombo));
      host.querySelectorAll('[data-morph-trait]').forEach(el=>el.setAttribute('aria-pressed',String(value.traits[el.dataset.morphTrait]===el.dataset.morphState)));
    };
    const showResult=()=>{
      result.hidden=strict||manual||!input.value.trim();
      result.textContent=result.hidden?'':input.value;
    };
    const show=()=>{
      host.hidden=manual; input.hidden=!manual;
      toggle.textContent=manual?'선택해서 입력':'직접 입력';
      toggle.setAttribute('aria-expanded',String(manual));
      showResult();
      host.querySelector('#morph-legacy-hint').hidden=strict||!!value.extra||!!parse(input.value,standard);
    };
    const apply=(next,normal=false)=>{
      if(other.checked)next={...next,extra:extra.value.trim(),omitted:false};
      const message=validate({...next,omitted:false},standard);
      if(message){
        fill();error.textContent=message;error.hidden=false;
        if(other.checked&&extra.value.trim()!==(value.extra||''))extra.setAttribute('aria-invalid','true');
        return;
      }
      if(strict)next=editorSelection(next,normal);
      const text=format(next,standard);
      error.hidden=true;extra.removeAttribute('aria-invalid');value=next;
      if(strict){input.morphSelection=value;host.querySelector('#morph-source-review')?.remove();}
      applying=true;input.value=text;fill();input.dispatchEvent(new doc.defaultView.Event('input',{bubbles:true}));applying=false;
      show();
    };
    other.onchange=()=>{
      setOther(other.checked);
      if(other.checked)extra.focus();
      else if(value.extra)apply({...value,extra:''});
    };
    extra.oninput=event=>{event.stopPropagation();apply(value);};
    const updateCombos=event=>{
      if(!event.target.matches('[data-morph-combo]'))return;
      event.stopPropagation();
      // Native checkboxes emit input followed by change for a single action.
      if(value.combos.includes(event.target.dataset.morphCombo)===event.target.checked)return;
      apply({...value,combos:[...host.querySelectorAll('[data-morph-combo]')].filter(el=>el.checked).map(el=>el.dataset.morphCombo)});
    };
    host.addEventListener('input',updateCombos);host.addEventListener('change',updateCombos);
    host.addEventListener('click',event=>{
      const button=event.target.closest('[data-morph-state]');if(!button)return;
      const name=button.dataset.morphTrait,status=button.dataset.morphState;
      apply({...value,traits:{...value.traits,[name]:value.traits[name]===status?'':status}});
    });
    input.addEventListener('input',()=>{
      if(applying)return;
      value=editorValue(input.value)||empty();if(strict)input.morphSelection=null;fill();
      showResult();
    });
    toggle.onclick=()=>{
      if(!input.checkMorph())return;
      manual=!manual;value=editorValue(input.value)||empty();setOther(!!value.extra);fill();show();
      if(manual)input.focus();
    };
    if(strict)host.querySelector('#entry-morph-normal').onclick=()=>{setOther(false);apply(empty(),input.value!=='노말'||!input.morphSelection);};
    const reset=doc.getElementById('entry-morph-reset');if(reset)reset.onclick=()=>{setOther(false);apply(empty());if(strict)doc.getElementById('entry-note')?.focus();};
    fill();show();
  }
  return { STANDARD, combos, traits, states, empty, format, parse, suggest, selection, submissionError, broadcastCopy, validate, bind };
});
