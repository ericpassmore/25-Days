(() => {
  'use strict';
  const days = window.ADVENTURE_DAYS;
  const dayNumber = Number(document.body.dataset.day || 0);
  const pad = n => String(n).padStart(2, '0');
  const esc = text => String(text ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const unlock = window.AdventureSchedule.unlockTime;
  const isOpen = window.AdventureSchedule.isOpen;
  const dateText = n => new Date(unlock(n)).toLocaleString(undefined, {year:'numeric',month:'long',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
  let signedIn = false, values = {}, photos = [], pending = null, saveChain = Promise.resolve();
  let saveRevision = 0, savedRevision = 0;
  const api = async (url, payload) => {
    const opts = {credentials:'same-origin',cache:'no-store'};
    if (payload) { opts.method = 'POST'; opts.headers = {'Content-Type':'application/json'}; opts.body = JSON.stringify(payload); }
    const response = await fetch(`api/${url}`,opts);
    let json = {}; try { json = await response.json(); } catch {}
    if (!response.ok) throw new Error(json.error || 'Something went wrong. Please try again.');
    return json;
  };
  const status = (message, isError = false) => { const el = document.querySelector('#save-status'); if (el) { el.textContent = message; el.classList.toggle('error',isError); } };
  function syncSave() {
    clearTimeout(pending); pending = null;
    if (!signedIn || savedRevision === saveRevision) return saveChain;
    const revision = saveRevision;
    const snapshot = {...values};
    saveChain = saveChain.catch(()=>{}).then(() => api('progress',{values:snapshot})).then(() => {
      savedRevision = Math.max(savedRevision, revision);
      if (savedRevision === saveRevision) status('Your progress is saved.');
    }).catch(error => { status(`${error.message} Your latest changes have not been saved.`,true); throw error; });
    return saveChain;
  }
  function change(key,val) {
    values[key] = val; saveRevision++; status('Saving…');
    clearTimeout(pending); pending=setTimeout(() => syncSave().catch(()=>{}),500);
  }
  const header = document.querySelector('.top-links');
  header.insertAdjacentHTML('beforeend','<button class="header-pill account-button" id="account-button" type="button">Sign in</button>');
  document.body.insertAdjacentHTML('beforeend',`<dialog id="account-dialog" class="account-dialog" aria-labelledby="account-title"><form id="account-form"><div class="eyebrow">Your adventure awaits</div><h2 id="account-title">Welcome, adventurer</h2><p>Choose a four-digit PIN to start, or enter the PIN you already created. Remember it so you can return on another device.</p><label class="form-field" for="pin">Four-digit PIN</label><input id="pin" name="pin" type="password" inputmode="numeric" autocomplete="off" pattern="[0-9]{4}" maxlength="4" required aria-describedby="pin-help"><p id="pin-help" class="pin-help">A PIN is easy to guess, so keep personal information out of your adventure.</p><p id="account-error" class="error" role="alert"></p><div class="dialog-actions"><button class="button" id="sign-in" type="submit">Sign in</button><button class="button secondary" id="register" type="button">Create adventure</button><button class="text-button" id="close-dialog" type="button">Cancel</button></div></form></dialog>`);
  const dialog=document.querySelector('#account-dialog');
  function showDialog(){document.querySelector('#account-error').textContent='';document.querySelector('#pin').value='';dialog.showModal();setTimeout(()=>document.querySelector('#pin').focus(),0);}
  async function loadProgress(){const data=await api('progress');values=data.values;photos=data.photos;saveRevision=0;savedRevision=0;}
  async function authenticate(action) {
    const input=document.querySelector('#pin');
    if (!input.reportValidity()) return;
    document.querySelector('#account-error').textContent='';
    try { await api(action,{pin:input.value}); signedIn=true; await loadProgress(); dialog.close(); render(); }
    catch(error){document.querySelector('#account-error').textContent=error.message;}
  }
  document.querySelector('#account-form').addEventListener('submit',e=>{e.preventDefault();authenticate('login');});
  document.querySelector('#register').addEventListener('click',()=>authenticate('register'));
  document.querySelector('#close-dialog').addEventListener('click',()=>dialog.close());
  document.querySelector('#account-button').addEventListener('click',async()=>{
    if(!signedIn){showDialog();return;}
    try { await syncSave(); await api('logout',{}); signedIn=false;values={};photos=[];render(); }
    catch(error){status(error.message,true);}
  });
  function headerState(){document.querySelector('#account-button').textContent=signedIn?'Sign out':'Sign in';}
  function artCard([name,cue],index,type, selectable=false, checked=false){
    const src = type==='race'&&index===3 ? 'lizard' : `${type}-${pad(index+1)}`;
    const content=`<img src="assets/${src}.jpg" alt="" loading="lazy"><span class="art-card-copy"><strong>${esc(name)}</strong><span>${esc(cue)}</span></span>`;
    if(!selectable)return `<div class="art-card">${content}</div>`;
    const inputType=selectable==='favorite'?'checkbox':'radio';
    const value=selectable==='favorite'?`favorite_${index}`:selectable;
    return `<label class="art-card selectable"><input type="${inputType}" name="${esc(value)}" data-key="${esc(value)}" value="${esc(name)}" ${checked?'checked':''}><span class="selection-mark" aria-hidden="true">✓</span>${content}</label>`;
  }
  function picturePicker(type, key, list){
    const mode=key==='favorite'?'favorite':key;
    return `<section class="panel"><span class="eyebrow">${type==='race'?'Meet the adventurers':'Choose your path'}</span><h2>${type==='race'?'Find your inspiration':'Meet the classes'}</h2><p class="status">${key==='favorite'?'Select any favorites. You can change your mind.':'Select one, or write your own idea below.'}</p><div class="art-grid">${list.map((item,i)=>artCard(item,i,type,mode,key==='favorite'?!!values[`favorite_${i}`]:values[key]===item[0])).join('')}</div>${key!=='favorite'?field(key==='race'?'customRace':'customClass',`Or imagine your own ${key}`,'input'):''}</section>`;
  }
  function field(key,label,type='textarea'){
    const val=esc(values[key]||'');
    const limit=key==='name'?80:(key==='originParagraph'||key==='classParagraph'?600:10000);
    return `<label class="form-field">${esc(label)}${type==='input'?`<input data-key="${esc(key)}" maxlength="${limit}" value="${val}">`:`<textarea data-key="${esc(key)}" maxlength="${limit}">${val}</textarea>`}</label>`;
  }
  function photo(name,label){
    return `<section class="panel"><div class="eyebrow">Your artwork</div><h2>${label}</h2><p class="status">Choose a photo of your drawing. You can replace it whenever you like.</p><label class="upload-button">Choose a photo<input type="file" data-photo="${name}" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" aria-label="${label}"></label>${photos.includes(name)?`<div class="photo-frame"><img src="api/photo/${name}?v=${Date.now()}" alt="${label}"></div>`:''}</section>`;
  }
  function stats(){
    const stats=['Strength','Dexterity','Constitution','Intelligence','Wisdom','Charisma'];
    return `<section class="panel"><div class="eyebrow">Six abilities</div><h2>Roll your stats</h2><p class="status">Use your own dice, or use the roller here. Each roll adds the three highest of four six-sided dice.</p><div class="stat-grid">${stats.map(s=>`<div class="stat-item"><label for="stat_${s}">${s}</label><div class="stat-controls"><input id="stat_${s}" type="number" min="3" max="18" data-key="stat_${s}" value="${esc(values[`stat_${s}`] || '')}" inputmode="numeric"><button type="button" class="roll-button" data-roll="${s}">Roll dice</button></div><small id="roll_${s}" class="status">${esc(values[`roll_${s}`]||'')}</small></div>`).join('')}</div></section>`;
  }
  function sheet(){
    const get=k=>esc(values[k]||'—');
    const race=values.customRace||values.race||'—',className=values.customClass||values.class||'—';
    return `<section class="panel final-sheet" id="final-sheet"><div class="eyebrow">A character of your own</div><h2>${get('name')}</h2><p>${esc(race)} · ${esc(className)}</p>${photos.includes('final22')?`<img class="sheet-photo" src="api/photo/final22?v=${Date.now()}" alt="Final character drawing">`:''}<div class="sheet-part"><h3>My origin</h3><p>${get('originParagraph')}</p></div><div class="sheet-part"><h3>My class and abilities</h3><p>${get('classParagraph')}</p></div><div class="sheet-part"><h3>My stats</h3><div class="sheet-stats">${['Strength','Dexterity','Constitution','Intelligence','Wisdom','Charisma'].map(s=>`<span><b>${s}</b> ${get(`stat_${s}`)}</span>`).join('')}</div></div></section><div class="print-action"><button type="button" class="button secondary" id="print-sheet">Print or save my sheet</button></div>`;
  }
  function renderHome(){
    document.querySelector('#calendar').innerHTML=days.map((day,i)=>{
      const n=i+1, open=isOpen(n),done=values[`done_${n}`];
      return `<a class="calendar-card ${open?'':'locked-card'}" href="day-${pad(n)}.html" ${!open?'aria-label="Day '+n+', opens '+esc(dateText(n))+'"':''}><span class="card-top"><span>Day <span class="card-number">${pad(n)}</span></span><span>${open?(done?'✓ Done':'Open'):'◈ Locked'}</span></span><strong>${open?esc(day.title):'A little mystery'}</strong><small>${open?esc(day.eyebrow):'Opens '+esc(dateText(n))}</small></a>`;
    }).join('');
  }
  function renderDay(){
    const day=days[dayNumber-1]; if(!day)return;
    document.querySelector('#day-number').textContent=`Day ${dayNumber} · December ${dayNumber}`;
    const title=document.querySelector('#day-title'), intro=document.querySelector('#day-intro');
    const steps=document.querySelector('#day-steps'), stepPanel=steps.closest('.panel');
    const art=document.querySelector('#art'), activity=document.querySelector('#activity');
    const aside=document.querySelector('.side-note');
    document.querySelector('#day-previous').innerHTML=dayNumber>1?`<a href="day-${pad(dayNumber-1)}.html">Previous day</a>`:'<span></span>';
    document.querySelector('#day-next').innerHTML=dayNumber<25?`<a href="day-${pad(dayNumber+1)}.html">Next day</a>`:'<a href="index.html">Back to the journey</a>';
    if(!isOpen(dayNumber)){
      document.title=`Day ${dayNumber} · 25 Days of Adventure`;title.textContent='A little mystery awaits';
      intro.textContent=`This adventure opens ${dateText(dayNumber)}. Come back then to see what is waiting!`;
      stepPanel.hidden=true; art.innerHTML='';activity.innerHTML='';aside.hidden=true;return;
    }
    document.title=`Day ${dayNumber}: ${day.title} · 25 Days of Adventure`; title.textContent=day.title; intro.textContent=day.intro;
    if (dayNumber===2) intro.innerHTML=esc(day.intro).replace('inspiration, not rules','<strong>inspiration, not rules</strong>');
    steps.innerHTML=day.steps.map(s=>`<li>${esc(s)}</li>`).join('');stepPanel.hidden=false;aside.hidden=false;
    if (!signedIn) {
      if(day.kind==='races') art.innerHTML=`<section class="panel"><span class="eyebrow">Meet the adventurers</span><h2>Find your inspiration</h2><div class="art-grid">${window.RACES.map((x,i)=>artCard(x,i,'race')).join('')}</div></section>`;
      else if(day.kind==='choose-race') art.innerHTML=`<section class="panel"><span class="eyebrow">Meet the adventurers</span><h2>Find your inspiration</h2><div class="art-grid">${window.RACES.map((x,i)=>artCard(x,i,'race')).join('')}</div></section>`;
      else if(day.kind==='choose-class') art.innerHTML=`<section class="panel"><span class="eyebrow">Choose your path</span><h2>Meet the classes</h2><div class="art-grid">${window.CLASSES.map((x,i)=>artCard(x,i,'class')).join('')}</div></section>`;
      else art.innerHTML='';
      activity.innerHTML='<section class="panel sign-in-panel"><h2>Save your adventure</h2><p>Sign in or create a four-digit PIN to save your ideas and come back later.</p><button type="button" class="button" id="open-login">Sign in or create an adventure</button></section>';
      document.querySelector('#open-login').addEventListener('click',showDialog);return;
    }
    art.innerHTML='';
    if(day.kind==='races')art.innerHTML=picturePicker('race','favorite',window.RACES);
    if(day.kind==='choose-race')art.innerHTML=picturePicker('race','race',window.RACES)+`<section class="panel"><h2>Picture your character</h2>${field('raceIdeas','What details make your character special?')}</section>`;
    if(day.kind==='choose-class')art.innerHTML=picturePicker('class','class',window.CLASSES)+`<section class="panel"><h2>Your class</h2>${field('classWhy','Why did you choose this class?')}</section>`;
    const fields=(day.fields||[]).map(([key,label])=>field(key,label,key==='name'?'input':'textarea')).join('');
    let body=fields?`<section class="panel"><div class="eyebrow">Your ideas</div><h2>Make it your own</h2>${fields}</section>`:'';
    if(day.kind==='stats')body+=stats();
    if(dayNumber===5)body+=photo('sketch05','Your first sketch');
    if(dayNumber===16)body+=photo('sketch16','Your practice drawing');
    if(dayNumber===22)body+=photo('final22','Your final drawing');
    if(day.kind==='reveal')body+=sheet();
    body+=`<section class="panel progress-panel"><label class="complete-label"><input type="checkbox" data-key="done_${dayNumber}" ${values[`done_${dayNumber}`]?'checked':''}> Mark this day complete</label><p id="save-status" class="status" role="status">Your progress is saved.</p><button type="button" class="text-button save-button" id="save-now">Save now</button></section>`;
    activity.innerHTML=body;
  }
  function render(){headerState(); if(dayNumber)renderDay();else renderHome();}
  document.addEventListener('input',event=>{
    const target=event.target, key=target.dataset.key; if(!signedIn||!key||target.type==='radio')return;
    if ((key==='customRace'||key==='customClass') && target.value.trim()) { const radioKey=key==='customRace'?'race':'class'; values[radioKey]=''; document.querySelectorAll(`input[name="${radioKey}"]`).forEach(el=>el.checked=false); }
    change(key,target.type==='checkbox'?target.checked:target.value);
  });
  document.addEventListener('change',async event=>{
    const t=event.target,key=t.dataset.key;
    if(signedIn && key && t.type==='radio'){change(key,t.value); if(key==='race'&&values.customRace){values.customRace='';saveRevision++;const el=document.querySelector('[data-key=customRace]');if(el)el.value='';} if(key==='class'&&values.customClass){values.customClass='';saveRevision++;const el=document.querySelector('[data-key=customClass]');if(el)el.value='';}}
    if(t.dataset.photo && t.files?.[0]){
      const file=t.files[0]; if(!file.type.startsWith('image/')){status('Please choose an image file.',true);return;}
      try{
        status('Uploading your drawing…');
        const url=URL.createObjectURL(file), image=new Image();
        await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('This image could not be opened. Try a JPG or PNG.'));image.src=url;});
        const canvas=document.createElement('canvas'),scale=Math.min(1,1600/Math.max(image.width,image.height));canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);URL.revokeObjectURL(url);
        await api(`photo/${t.dataset.photo}`,{data:canvas.toDataURL('image/jpeg',.84)});if(!photos.includes(t.dataset.photo))photos.push(t.dataset.photo);render(); status('Your drawing is saved.');
      }catch(error){status(error.message,true);}
    }
  });
  document.addEventListener('click',event=>{
    const link=event.target.closest('a[href]');
    if(link && signedIn && saveRevision > savedRevision && link.origin === location.origin && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && (!link.target || link.target === '_self')) {
      event.preventDefault(); status('Saving before you leave…'); syncSave().then(()=>location.assign(link.href)).catch(()=>{}); return;
    }
    if(event.target.id==='save-now'){status('Saving…');syncSave().then(()=>status('Your progress is saved.')).catch(()=>{});}
    const roll=event.target.closest('[data-roll]');
    if(roll){const vals=Array.from({length:4},()=>{let x;do{x=crypto.getRandomValues(new Uint8Array(1))[0];}while(x>=252);return x%6+1;});const sorted=[...vals].sort((a,b)=>a-b),total=sorted.slice(1).reduce((a,b)=>a+b,0),name=roll.dataset.roll;document.querySelector(`#stat_${name}`).value=total;document.querySelector(`#roll_${name}`).textContent=`Rolled ${vals.join(', ')}; dropped ${sorted[0]}.`;change(`stat_${name}`,String(total));change(`roll_${name}`,`Rolled ${vals.join(', ')}; dropped ${sorted[0]}.`);}
    if(event.target.id==='print-sheet')window.print();
  });
  window.addEventListener('beforeunload',event=>{if(signedIn && saveRevision > savedRevision){event.preventDefault();event.returnValue='';}});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&pending)syncSave().catch(()=>{});});
  render();
  api('session').then(async data=>{signedIn=data.signedIn;if(signedIn)await loadProgress();render();}).catch(()=>{const b=document.querySelector('#account-button');b.textContent='Sign in unavailable';b.title='The adventure server is not available.';});
})();
