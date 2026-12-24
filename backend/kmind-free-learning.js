/* K-MIND Free Learning Engine: public metadata + local OCR/text extraction.
   No paid AI/API. Extracted content is always saved as Pending for user review. */
(() => {
  'use strict';
  if (!/k-mind\.html$/.test(location.pathname)) return;
  const cloud = window.KCypherCloud;
  const anchor = document.getElementById('knowledgeBrain') || document.getElementById('kmindAsk');
  if (!cloud || !anchor) return;
  const card = document.createElement('section');
  card.className = 'card';
  card.id = 'kmindFreeEngine';
  card.innerHTML = '<h2>FREE SELF-LEARNING ENGINE</h2><p>Public book catalogue, open learning summaries aur aapki photo/PDF se text nikaal kar Pending Library mein jama karein. Koi paid AI API nahi.</p><p class="warning">Yeh Knowledge Collector + Search hai, generative AI model nahi. Book title se poori kitab nahi milti. Sirf public metadata aur short summaries use honge. Har item pehle Pending rahega.</p><label>Book ka naam / topic<input id="kmFreeQuery" maxlength="180" placeholder="Book ya topic ka naam"></label><div class="actions"><button id="kmFreeBooks" type="button">Public book catalogues search</button><button id="kmFreeOpen" class="secondary" type="button">Open learning summaries search</button></div><div id="kmFreeResults"></div><label>Photo / text-PDF<input id="kmFreeFile" type="file" accept="image/png,image/jpeg,image/webp,application/pdf"></label><div class="actions"><button id="kmFreeOCR" type="button">Extract text locally</button></div><label>Lesson title<input id="kmFreeTitle" maxlength="160"></label><label>Learning content<textarea id="kmFreeContent" rows="7" maxlength="12000" placeholder="Extracted text yahan aayega"></textarea></label><div class="actions"><button id="kmFreeSave" type="button">Save as Pending Lesson</button></div><p id="kmFreeStatus" role="status">Photo OCR browser mein locally hota hai; photo OCR service par upload nahi hoti.</p>';
  anchor.insertAdjacentElement('afterend', card);
  const intelligenceScript = document.createElement('script');
  intelligenceScript.src = './backend/kmind-intelligence.js';
  intelligenceScript.defer = true;
  intelligenceScript.onerror = () => { const note=document.createElement('p'); note.className='warning'; note.textContent='Intelligence workspace module could not load. Existing learning tools remain available.'; card.appendChild(note); };
  document.head.appendChild(intelligenceScript);
  const $ = id => document.getElementById(id);
  const status = (s, bad=false) => { $('kmFreeStatus').textContent=s; $('kmFreeStatus').style.color=bad?'#b4233a':'#087f50'; };
  const safeUrl = s => { try { const u=new URL(s); return u.protocol==='https:'?u.href:''; } catch (_) { return ''; } };
  const draft = (title, content, url, type) => { $('kmFreeTitle').value=String(title||'Learning note').slice(0,160); $('kmFreeContent').value=String(content||'').slice(0,12000); $('kmFreeContent').dataset.url=safeUrl(url||''); $('kmFreeContent').dataset.type=type||'book'; };
  function addResult(title, description, url, choose) {
    const el=document.createElement('article'); el.className='entry';
    const h=document.createElement('h3'); h.textContent=title; el.appendChild(h);
    const p=document.createElement('p'); p.textContent=description||'No public description available.'; el.appendChild(p);
    if(url){const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Open source / preview';el.appendChild(a);}
    const b=document.createElement('button');b.type='button';b.textContent='Use as Pending Lesson';b.addEventListener('click',choose);el.appendChild(b);
    $('kmFreeResults').appendChild(el);
  }
  $('kmFreeBooks').addEventListener('click', async () => {
    const q=$('kmFreeQuery').value.trim(); if(!q)return status('Book ya topic ka naam likhein.',true);
    $('kmFreeResults').replaceChildren(); status('Public book catalogues search ho rahe hain…');
    try {
      const [g,o]=await Promise.all([
        fetch('https://www.googleapis.com/books/v1/volumes?q='+encodeURIComponent(q)+'&maxResults=5').then(r=>{if(!r.ok)throw Error('Google Books unavailable');return r.json();}),
        fetch('https://openlibrary.org/search.json?q='+encodeURIComponent(q)+'&limit=5&fields=title,author_name,first_publish_year,key').then(r=>{if(!r.ok)throw Error('Open Library unavailable');return r.json();})
      ]);
      let n=0;
      (g.items||[]).forEach(x=>{const v=x.volumeInfo||{};const title=v.title||'Untitled';const desc=[(v.authors||[]).join(', '),v.publishedDate,v.description].filter(Boolean).join(' · ').slice(0,1800);const url=safeUrl(v.previewLink||v.infoLink||'');addResult(title,desc,url,()=>{draft(title,'Public catalogue description (not the full book):\n'+(desc||'No description supplied.')+(url?'\n\nSource: '+url:''),url,'book');status('Catalogue draft ready. Review karke Pending mein save karein.');});n++;});
      (o.docs||[]).forEach(x=>{const title=x.title||'Untitled';const desc=[(x.author_name||[]).join(', '),x.first_publish_year].filter(Boolean).join(' · ');const url=x.key?safeUrl('https://openlibrary.org'+x.key):'';addResult(title,desc,url,()=>{draft(title,'Open Library catalogue metadata:\n'+desc+'\nThis is metadata, not the full book.'+(url?'\n\nSource: '+url:''),url,'book');status('Catalogue metadata draft ready.');});n++;});
      status(n?n+' public catalogue results found.':'No matching public catalogue results.',!n);
    } catch(e){status('Catalogue search failed: '+(e.message||'network error'),true);}
  });
  $('kmFreeOpen').addEventListener('click', async () => {
    const q=$('kmFreeQuery').value.trim(); if(!q)return status('Topic ka naam likhein.',true);
    $('kmFreeResults').replaceChildren();status('Open educational summaries search ho rahe hain…');
    try{
      const url='https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch='+encodeURIComponent(q)+'&gsrlimit=5&prop=extracts&exintro=1&explaintext=1&format=json&origin=*';
      const r=await fetch(url);if(!r.ok)throw Error('Open summary search unavailable');const data=await r.json();
      const pages=Object.values(data.query?.pages||{}).sort((a,b)=>(a.index||0)-(b.index||0));
      pages.forEach(x=>{const link=safeUrl('https://en.wikipedia.org/?curid='+x.pageid);const extract=String(x.extract||'').slice(0,3200);addResult(x.title||q,extract,link,()=>{draft(x.title||q,'Open educational summary (short extract):\n'+extract+'\n\nSource: '+link,link,'book');status('Summary draft ready. Check attribution and accuracy before saving.');});});
      status(pages.length?pages.length+' open summary results found.':'No matching summary found.',!pages.length);
    }catch(e){status('Open summary search failed: '+(e.message||'network error'),true);}
  });
  function loadScript(src){return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.async=true;s.onload=resolve;s.onerror=()=>reject(Error('Extraction library could not load.'));document.head.appendChild(s);});}
  $('kmFreeOCR').addEventListener('click', async () => {
    const f=$('kmFreeFile').files?.[0];if(!f)return status('Photo ya PDF select karein.',true);if(f.size>8*1024*1024)return status('File 8 MB se chhoti honi chahiye.',true);
    try{
      if(f.type==='application/pdf'){
        status('PDF text locally extract ho raha hai…');if(!window.pdfjsLib)await loadScript('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js');
        window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
        const pdf=await window.pdfjsLib.getDocument({data:await f.arrayBuffer()}).promise;const pages=[];
        for(let i=1;i<=Math.min(pdf.numPages,30);i++){const p=await pdf.getPage(i);const t=await p.getTextContent();const line=t.items.map(x=>x.str||'').join(' ');if(line.trim())pages.push('Page '+i+': '+line);}
        const text=pages.join('\n\n').slice(0,12000);if(!text)throw Error('Selectable PDF text nahi mila. Scanned PDF OCR abhi supported nahi.');
        draft(f.name.replace(/\.pdf$/i,''),text,'','book');status('PDF text extracted. Review karke Pending mein save karein.');
      } else if(['image/png','image/jpeg','image/webp'].includes(f.type)){
        status('Local OCR engine load ho raha hai…');if(!window.Tesseract)await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');
        const worker=await window.Tesseract.createWorker('eng+hin');try{const result=await worker.recognize(f);const text=String(result.data?.text||'').trim().slice(0,12000);if(!text)throw Error('Photo se readable text nahi mila.');draft('Photo lesson · '+f.name,text,'','photo');status('Photo OCR complete. Browser mein locally process hua.');}finally{await worker.terminate();}
      } else throw Error('PNG/JPG/WEBP photo ya text-based PDF select karein.');
    }catch(e){status(e.message||'Text extraction failed.',true);}
  });
  $('kmFreeSave').addEventListener('click',async()=>{
    const title=$('kmFreeTitle').value.trim(),content=$('kmFreeContent').value.trim();if(!title||!content)return status('Title aur learning content dono zaroori hain.',true);
    const b=$('kmFreeSave');b.disabled=true;
    try{const user=await cloud.currentUser();const type=$('kmFreeContent').dataset.type==='photo'?'photo':'book';const source=safeUrl($('kmFreeContent').dataset.url||'');const {error}=await cloud.client.from('kmind_lessons').insert({user_id:user.id,title:title.slice(0,160),content:content.slice(0,12000),source_type:type,source_url:source||null,status:'pending'});if(error)throw error;status('Private Pending Lesson saved. Review/Approve ke baad hi user-taught knowledge maana jayega.');$('kmFreeTitle').value='';$('kmFreeContent').value='';$('kmFreeFile').value='';}catch(e){status('Save failed: '+(e.message||'check sign-in'),true);}finally{b.disabled=false;}
  });
})();