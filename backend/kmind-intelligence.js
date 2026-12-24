/* K-MIND eight-concept intelligence workspace.
   Uses only the signed-in user's approved lessons and self-reported learning reviews.
   Research results are attributed public summaries/catalogue metadata, not authoritative advice. */
(() => {
  'use strict';
  if (!/k-mind\\.html$/.test(location.pathname)) return;
  const cloud = window.KCypherCloud;
  const anchor = document.getElementById('kmindFreeEngine');
  if (!cloud || !anchor || document.getElementById('kmindIntelligence')) return;

  const card = document.createElement('section');
  card.className = 'card';
  card.id = 'kmindIntelligence';
  card.innerHTML = `
    <h2>8-CONCEPT INTELLIGENCE WORKSPACE</h2>
    <p>Ek hi K-MIND system: knowledge, memory, reasoning, adaptive practice, self-review, multimodal learning, research aur measurable progress.</p>
    <div class="grid" id="kmiConcepts">
      <div class="entry"><b>1 · Knowledge Brain</b><p>Approved lessons ko topic-wise use karta hai.</p><small>Existing Knowledge Brain</small></div>
      <div class="entry"><b>2 · Long-Term Memory</b><p>Saved lessons aur revision history ko use karta hai.</p><small>Existing Learning Memory</small></div>
      <div class="entry"><b>3 · Reasoning Engine</b><p>Step-by-step practice prompts aur explanation checks.</p><small>Practice mode · not autonomous model training</small></div>
      <div class="entry"><b>4 · Adaptive Learning</b><p>Kam practice ya low self-rating wale lessons ko priority.</p><small>Personalized from your saved reviews</small></div>
      <div class="entry"><b>5 · Self-Evaluation</b><p>Har lesson par apni understanding rate karke review save karein.</p><small>Self-reported; not an objective IQ score</small></div>
      <div class="entry"><b>6 · Multimodal Intelligence</b><p>Text, browser voice input, photo OCR aur text-PDF extraction.</p><small>Existing input tools · video understanding not yet supported</small></div>
      <div class="entry"><b>7 · Research Engine</b><p>Public educational summaries aur book catalogue metadata with source links.</p><small>Source-attributed search</small></div>
      <div class="entry"><b>8 · Intelligence Benchmark</b><p>Practice volume, reviewed lessons aur self-rating trend.</p><small>Learning progress indicators, not an IQ test</small></div>
    </div>
    <div class="grid">
      <div><span class="pill" id="kmiLessonMetric">0 approved lessons</span></div>
      <div><span class="pill" id="kmiReviewMetric">0 saved reviews</span></div>
      <div><span class="pill" id="kmiAverageMetric">No rating yet</span></div>
      <div><span class="pill" id="kmiCoverageMetric">0 lessons reviewed</span></div>
    </div>
    <h3>Adaptive next lesson</h3><div id="kmiAdaptive" class="note">Sign in karke learning priorities load karein.</div>
    <h3>Reasoning practice</h3>
    <label for="kmiDrillType">Practice topic</label>
    <select id="kmiDrillType"><option value="compare">Compare two ideas</option><option value="cause">Cause and effect</option><option value="risk">Risk and uncertainty</option><option value="explain">Explain in your own words</option></select>
    <button type="button" id="kmiNewDrill" class="secondary">New practice prompt</button>
    <p id="kmiPrompt" class="note" aria-live="polite">Prompt generate karne ke liye button dabayein.</p>
    <label for="kmiReasonAnswer">Your reasoning / explanation</label>
    <textarea id="kmiReasonAnswer" maxlength="3000" placeholder="Apne steps, evidence aur conclusion likhein..."></textarea>
    <p class="note">Review checklist: (1) claim clear hai? (2) evidence diya? (3) alternative explanation dekhi? (4) uncertainty batayi? K-MIND abhi is answer ko objectively grade nahi karta.</p>
    <h3>Self-evaluation & benchmark</h3>
    <label for="kmiLesson">Reviewed lesson</label><select id="kmiLesson"><option value="">Choose an approved lesson</option></select>
    <label for="kmiRating">Apni understanding rate karein (1 = needs practice, 5 = can explain confidently)</label>
    <select id="kmiRating"><option value="1">1 · Needs practice</option><option value="2">2 · Basic</option><option value="3" selected>3 · Developing</option><option value="4">4 · Good</option><option value="5">5 · Can explain</option></select>
    <label for="kmiReflection">What did you understand / what remains unclear?</label>
    <textarea id="kmiReflection" maxlength="2500" placeholder="Apni learning reflection likhein..."></textarea>
    <button type="button" id="kmiSaveReview">Save learning review</button>
    <p id="kmiStatus" class="note" role="status"></p>
    <h3>Research Engine</h3>
    <label for="kmiResearchQuery">Topic / book title</label><input id="kmiResearchQuery" maxlength="160" placeholder="e.g. memory, critical thinking, EMA">
    <div class="actions"><button type="button" id="kmiResearchOpen" class="secondary">Search public summaries</button><button type="button" id="kmiResearchBooks" class="secondary">Search book catalogues</button></div>
    <div id="kmiResearchResults"></div>
    <p class="note">Research search is supplementary: verify important claims with multiple reliable sources. Search results are not automatically taught knowledge; review and save notes as Pending in the Learning workspace.</p>
  `;
  anchor.insertAdjacentElement('afterend', card);
  const $ = id => document.getElementById(id);
  const status = (message, bad=false) => { $('kmiStatus').textContent=message; $('kmiStatus').style.color=bad?'#b4233a':'#087f50'; };
  const safeHttps = value => { try { const u=new URL(value); return u.protocol==='https:'?u.href:''; } catch (_) { return ''; } };
  const addSource = (title, description, url, label) => {
    const item=document.createElement('article');item.className='entry';
    const h=document.createElement('b');h.textContent=title;item.appendChild(h);
    const p=document.createElement('p');p.textContent=description||'No summary available.';item.appendChild(p);
    const href=safeHttps(url);
    if(href){const a=document.createElement('a');a.href=href;a.target='_blank';a.rel='noopener noreferrer';a.textContent=label||'Open source';item.appendChild(a);}
    $('kmiResearchResults').appendChild(item);
  };
  const prompts = {
    compare:['Do learning ke tareeqon ka comparison karein. Kis situation mein pehla behtar hoga, kis mein doosra? Apne criteria aur evidence likhein.','EMA aur SMA ke concepts ko apne notes ke basis par compare karein. Similarities, differences aur limitations batayein.'],
    cause:['Ek result dekhkar uske kam se kam do possible causes batayein. Kaunsa evidence har cause ko support ya weaken karega?','Agar kisi learning topic ka test score girta hai, to possible reasons aur unhe check karne ka fair tareeqa batayein.'],
    risk:['Ek uncertain situation mein kya maloom hai, kya unknown hai, aur kaunsi additional information decision ko clearer karegi?','Risk management ke apne approved lesson se ek hypothetical example samjhayen; real-money trade ya signal na dein.'],
    explain:['Ek approved lesson ko beginner ko samjhane ke liye 3 steps mein explain karein, phir ek example aur ek limitation dein.','Ek concept ko apne shabdon mein samjhayen. Kaunsi baat evidence hai aur kaunsi aapki assumption?']
  };
  $('kmiNewDrill').addEventListener('click',()=>{
    const list=prompts[$('kmiDrillType').value]||prompts.explain;
    const current=$('kmiPrompt').dataset.last||'';
    const next=list.find(x=>x!==current)||list[0];
    $('kmiPrompt').textContent=next;$('kmiPrompt').dataset.last=next;$('kmiReasonAnswer').value='';
  });
  let currentUser=null, approved=[], reviews=[];
  async function load(){
    try{
      currentUser=await cloud.currentUser();
      const [lessonsResult,reviewsResult]=await Promise.all([
        cloud.client.from('kmind_lessons').select('id,title,content,created_at').eq('user_id',currentUser.id).eq('status','approved').order('created_at',{ascending:false}).limit(200),
        cloud.client.from('kmind_test_attempts').select('id,lesson_id,answer,self_rating,created_at').eq('user_id',currentUser.id).order('created_at',{ascending:false}).limit(200)
      ]);
      if(lessonsResult.error)throw lessonsResult.error;
      if(reviewsResult.error)throw reviewsResult.error;
      approved=lessonsResult.data||[];reviews=reviewsResult.data||[];
      render();
    }catch(error){status('Sign in karein; intelligence progress aapke private account se load hoga. '+(error.message||''),true);}
  }
  function render(){
    const counts=new Map(),ratings=new Map();
    reviews.forEach(r=>{counts.set(r.lesson_id,(counts.get(r.lesson_id)||0)+1);if(Number.isFinite(Number(r.self_rating))&&r.self_rating!==null){const a=ratings.get(r.lesson_id)||[];a.push(Number(r.self_rating));ratings.set(r.lesson_id,a);}});
    const rated=reviews.map(r=>Number(r.self_rating)).filter(n=>Number.isFinite(n)&&n>=1&&n<=5);
    const avg=rated.length?(rated.reduce((a,b)=>a+b,0)/rated.length).toFixed(1):null;
    $('kmiLessonMetric').textContent=approved.length+' approved lessons';
    $('kmiReviewMetric').textContent=reviews.length+' saved reviews';
    $('kmiAverageMetric').textContent=avg?('Self-rating avg '+avg+'/5'):'No rating yet';
    $('kmiCoverageMetric').textContent=counts.size+' lessons reviewed';
    $('kmiLesson').innerHTML='<option value="">Choose an approved lesson</option>'+approved.map(x=>'<option value="'+String(x.id).replace(/["&<>]/g,'')+'">'+String(x.title||'Untitled lesson').replace(/[&<>"]/g,'')+'</option>').join('');
    if(!approved.length){$('kmiAdaptive').textContent='Approved lessons nahi hain. Learning workspace mein pehle notes add karke approve karein.';return;}
    const ranked=approved.map(lesson=>{
      const rs=ratings.get(lesson.id)||[],mean=rs.length?rs.reduce((a,b)=>a+b,0)/rs.length:null;
      return {lesson,count:counts.get(lesson.id)||0,mean,priority:mean===null?0:mean};
    }).sort((a,b)=>a.priority-b.priority||a.count-b.count);
    const next=ranked[0];
    $('kmiAdaptive').textContent='Suggested focus: '+next.lesson.title+' · '+(next.mean===null?'No self-review yet':('Average self-rating '+next.mean.toFixed(1)+'/5'))+' · '+next.count+' review(s). Open Recall Test above to practise this lesson. This is a simple rule-based suggestion.';
  }
  $('kmiSaveReview').addEventListener('click',async()=>{
    const lessonId=$('kmiLesson').value,reflection=$('kmiReflection').value.trim(),rating=Number($('kmiRating').value);
    if(!currentUser||!lessonId||!reflection)return status('Lesson select karein aur reflection likhein.',true);
    const button=$('kmiSaveReview');button.disabled=true;
    try{
      const {error}=await cloud.client.from('kmind_test_attempts').insert({user_id:currentUser.id,lesson_id:lessonId,answer:reflection,feedback:'User self-evaluation · K-MIND 8-concept workspace',self_rating:rating});
      if(error)throw error;
      $('kmiReflection').value='';status('Learning review private account mein save ho gaya. Rating aapki self-assessment hai, objective score nahi.');
      await load();
    }catch(error){status('Review save nahi hua: '+(error.message||'unknown error'),true);}
    finally{button.disabled=false;}
  });
  async function research(kind){
    const q=$('kmiResearchQuery').value.trim();if(!q)return status('Research topic ya book title likhein.',true);
    $('kmiResearchResults').replaceChildren();status('Public sources search ho rahe hain…');
    try{
      if(kind==='summary'){
        const url='https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch='+encodeURIComponent(q)+'&gsrlimit=5&prop=extracts&exintro=1&explaintext=1&format=json&origin=*';
        const response=await fetch(url);if(!response.ok)throw new Error('Public summary search unavailable');
        const data=await response.json();const pages=Object.values(data.query?.pages||{}).sort((a,b)=>(a.index||0)-(b.index||0));
        pages.forEach(x=>addSource(x.title||q,String(x.extract||'').slice(0,1400),'https://en.wikipedia.org/?curid='+x.pageid,'Source: Wikipedia summary'));
        status(pages.length?pages.length+' public summaries found. Verify important claims independently.':'No public summaries found.',!pages.length);
      }else{
        const response=await fetch('https://openlibrary.org/search.json?q='+encodeURIComponent(q)+'&limit=6&fields=title,author_name,first_publish_year,key');
        if(!response.ok)throw new Error('Book catalogue unavailable');
        const data=await response.json();const docs=data.docs||[];
        docs.forEach(x=>addSource(x.title||'Untitled book',[(x.author_name||[]).slice(0,3).join(', '),x.first_publish_year||''].filter(Boolean).join(' · '),x.key?'https://openlibrary.org'+x.key:'','Open Library catalogue'));
        status(docs.length?docs.length+' catalogue records found; these are metadata, not full book texts.':'No catalogue records found.',!docs.length);
      }
    }catch(error){status('Research search failed: '+(error.message||'network error'),true);}
  }
  $('kmiResearchOpen').addEventListener('click',()=>research('summary'));
  $('kmiResearchBooks').addEventListener('click',()=>research('books'));
  load();
})();
