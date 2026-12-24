/* K-MIND retrieval engine v2: precise bilingual search over caller-supplied approved lessons only. */
(() => {
  'use strict';
  const STOP = new Set([
    'the','and','for','with','from','this','that','what','when','where','which','how','why','are','was','were','you','your','have','has','had','can','could','would','should',
    'kya','kaise','kyun','kab','kahan','kaun','hai','hain','tha','aur','ya','ke','ki','ka','ko','se','par','mein','mera','mere','mujhe','batao','samjhao','do','dena','please','aap','apne','karo'
  ]);
  const ALIASES = {
    ema:['exponential moving average','ईएमए','moving average','घातीय मूविंग एवरेज'],
    rsi:['relative strength index','आरएसआई','रिलेटिव स्ट्रेंथ इंडेक्स'],
    macd:['moving average convergence divergence','एमएसीडी','मूविंग एवरेज कन्वर्जेन्स डाइवर्जेन्स'],
    vwap:['volume weighted average price','वीडब्ल्यूएपी','वॉल्यूम वेटेड एवरेज प्राइस'],
    discipline:['अनुशासन','नियम','patience','धैर्य'],
    risk:['जोखिम','risk management','पूंजी सुरक्षा','जोखिम प्रबंधन']
  };
  const normalize = value => String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9\u0900-\u097f]+/g,' ').trim();
  const tokens = value => normalize(value).split(/\s+/u).filter(t => t.length > 1 && !STOP.has(t));
  function hasPhrase(haystack, phrase) {
    const h=' '+normalize(haystack)+' ', p=' '+normalize(phrase)+' ';
    return p.trim().length>0 && h.includes(p);
  }
  function expand(query) {
    const out=new Set(tokens(query));
    Object.entries(ALIASES).forEach(([key,aliases])=>{
      if(hasPhrase(query,key)||aliases.some(alias=>hasPhrase(query,alias))){
        out.add(key);
        aliases.forEach(alias=>tokens(alias).forEach(token=>out.add(token)));
      }
    });
    return [...out];
  }
  function excerpt(content,terms,max=720) {
    const raw=String(content||'').replace(/\s+/g,' ').trim();
    if(raw.length<=max)return raw;
    const n=normalize(raw);let at=-1;
    for(const term of terms){const p=n.indexOf(term);if(p>=0&&(at<0||p<at))at=p;}
    const start=Math.max(0,(at<0?0:at)-Math.floor(max*.28));
    return (start?'…':'')+raw.slice(start,start+max)+(start+max<raw.length?'…':'');
  }
  function search(question,lessons,limit=5) {
    const q=normalize(question),terms=expand(question);
    if(!terms.length)return [];
    return (Array.isArray(lessons)?lessons:[]).map(lesson=>{
      const titleTokens=tokens(lesson.title),bodyTokens=tokens(lesson.content);
      const titleSet=new Set(titleTokens),bodySet=new Set(bodyTokens),allSet=new Set([...titleTokens,...bodyTokens]);
      const matched=terms.filter(term=>allSet.has(term));
      const titleMatches=terms.filter(term=>titleSet.has(term));
      const phrase=q.length>3&&hasPhrase(String(lesson.title||'')+' '+String(lesson.content||''),q);
      const frequency=matched.reduce((sum,term)=>sum+Math.min(bodyTokens.filter(token=>token===term).length,3),0);
      const coverage=matched.length/terms.length;
      const score=titleMatches.length*7+matched.length*2+frequency+coverage*8+(phrase?12:0);
      return {lesson,score,matched:matched.slice(0,8),phrase,coverage};
    }).filter(result=>result.score>0)
      .sort((a,b)=>b.score-a.score||String(b.lesson.created_at||'').localeCompare(String(a.lesson.created_at||'')))
      .slice(0,Math.max(1,Math.min(10,Number(limit)||5)))
      .map(result=>({...result,excerpt:excerpt(result.lesson.content,result.matched)}));
  }
  window.KMindRetrieval=Object.freeze({search});
})();
