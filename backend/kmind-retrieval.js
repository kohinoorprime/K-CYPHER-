/* K-MIND retrieval engine v1: transparent search over approved lessons only. */
(() => {
  'use strict';
  const STOP = new Set(['the','and','for','with','from','this','that','what','when','where','which','how','why','are','was','were','you','your','have','has','had','can','could','would','should','kya','kaise','kyun','kab','kahan','kaun','hai','hain','tha','aur','ya','ke','ki','ka','ko','se','par','mein','mera','mere','mujhe','batao','samjhao','do','dena','please','aap','apne','karo']);
  const ALIASES = {ema:['exponential moving average','ईएमए','moving average'],rsi:['relative strength index','आरएसआई'],macd:['moving average convergence divergence','एमएसीडी'],vwap:['volume weighted average price','वीडब्ल्यूएपी'],discipline:['अनुशासन','नियम','patience'],risk:['जोखिम','risk management','पूंजी सुरक्षा']};
  const normalize = value => String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9\u0900-\u097f]+/g,' ').trim();
  const tokens = value => normalize(value).split(/\s+/u).filter(t => t.length > 1 && !STOP.has(t));
  function expand(query) {
    const out=new Set(tokens(query)), n=normalize(query);
    Object.entries(ALIASES).forEach(([key,aliases])=>{if(n.includes(key)||aliases.some(a=>n.includes(normalize(a)))){out.add(key);aliases.forEach(a=>tokens(a).forEach(t=>out.add(t)));}});
    return [...out];
  }
  function excerpt(content,terms,max=720) {
    const raw=String(content||'').replace(/\s+/g,' ').trim();if(raw.length<=max)return raw;
    const n=normalize(raw);let at=-1;for(const term of terms){const p=n.indexOf(term);if(p>=0&&(at<0||p<at))at=p;}
    const start=Math.max(0,(at<0?0:at)-Math.floor(max*.28));
    return (start?'…':'')+raw.slice(start,start+max)+(start+max<raw.length?'…':'');
  }
  function search(question,lessons,limit=5) {
    const q=normalize(question),terms=expand(question);if(!terms.length)return [];
    return (Array.isArray(lessons)?lessons:[]).map(lesson=>{
      const title=normalize(lesson.title),body=normalize(lesson.content),whole=title+' '+body;
      const matched=terms.filter(term=>whole.includes(term)),titleMatches=terms.filter(term=>title.includes(term));
      const phrase=q.length>3&&whole.includes(q),coverage=matched.length/terms.length;
      const frequency=matched.reduce((sum,term)=>sum+Math.min((whole.match(new RegExp(term,'g'))||[]).length,3),0);
      const score=titleMatches.length*5+matched.length*2+frequency+coverage*8+(phrase?12:0);
      return {lesson,score,matched:matched.slice(0,8),phrase,coverage};
    }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||String(b.lesson.created_at||'').localeCompare(String(a.lesson.created_at||''))).slice(0,Math.max(1,Math.min(10,limit))).map(x=>({...x,excerpt:excerpt(x.lesson.content,x.matched)}));
  }
  window.KMindRetrieval=Object.freeze({search});
})();