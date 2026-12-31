const AUTH_SCORE={ready:80,instant:60,public:60,optional:40,unknown:20,connect_required:0};
export function candidateList(payload){
  if(Array.isArray(payload?.candidates)) return payload.candidates;
  if(Array.isArray(payload?.routes)) return payload.routes;
  if(Array.isArray(payload?.providers)) return payload.providers;
  if(Array.isArray(payload)) return payload;
  return [];
}
export function candidateLabel(c){
  if(!c||typeof c!=='object') return String(c||'');
  return [c.provider||c.service, c.method, c.path||c.routeId||c.name||c.id, c.auth_status?('['+c.auth_status+']'):'', c.score!=null?('score '+c.score):''].filter(Boolean).join(' ');
}
function pathFitness(c,hint={}){
  const path=String(c.path||'');
  if(hint.path && path===hint.path) return 100;
  const needles=hint.pathIncludes||[];
  if(needles.length && needles.every(n=>path.includes(n))) return 45;
  if(hint.path && path && hint.path.split('/').filter(Boolean).every(p=>path.includes(p.replace(/[{}]/g,'')))) return 20;
  return 0;
}
export function rankCandidates(candidates,hint={}){
  return candidateList(candidates).map((c,i)=>{
    const auth=c.auth_status||c.authStatus||'unknown';
    const raw=Number(c.score??c.rank??c.relevance??(candidateList(candidates).length-i));
    const usable=auth!=='connect_required';
    const score=(usable?1000:0)+(AUTH_SCORE[auth]??20)+pathFitness(c,hint)+raw;
    return {...c,auth_status:auth,_score:score,_usable:usable,_rank:i+1};
  }).sort((a,b)=>b._score-a._score||String(a.routeId||a.path||'').localeCompare(String(b.routeId||b.path||'')));
}
export function chooseCandidate(ranked,hint={}){
  const top=(ranked||[]).slice(0,5);
  const chosen=top.find(c=>c._usable)||null;
  if(!chosen) return {chosen:null,reason:'No usable candidate: every returned route was connect_required or the search was empty.',shown:top};
  const why=[];
  if(chosen.auth_status) why.push('auth_status '+chosen.auth_status);
  if(chosen.score!=null) why.push('search score '+chosen.score);
  if(hint.path && chosen.path===hint.path) why.push('path matches the subtask');
  else if(chosen.path) why.push('best ranked usable path '+chosen.path);
  why.push('connect_required routes were rejected');
  return {chosen,reason:'Chose '+(chosen.routeId||chosen.path||'route')+' because '+why.join(', ')+'.',shown:top};
}
export function formatDiscoveryDetail(query,provider,ranked,choice){
  const shown=(choice?.shown||ranked||[]).slice(0,5).map((c,i)=>(i+1)+'. '+candidateLabel(c)).join(' · ');
  return 'Search query "'+query+'"'+(provider?' provider='+provider:' (provider ranking)')+
    ' returned '+(ranked||[]).length+' candidate(s). Top: '+(shown||'none')+'. '+(choice?.reason||'');
}
export function executeErrorText(ex){
  const body=ex?.result?.body ?? ex?.error ?? ex?.message ?? ex;
  if(typeof body==='string') return body.slice(0,500);
  try{return JSON.stringify(body).slice(0,500)}catch{return String(body).slice(0,500)}
}
export function isClientErrorStatus(status){
  const n=Number(status);
  return n>=400 && n<500 && n!==429;
}
export function rewriteExecuteCode(code,errorText,schema){
  if(!code) return null;
  let next=String(code);
  const blob=(String(errorText||'')+' '+JSON.stringify(schema||{})).toLowerCase();
  const quirks=JSON.stringify(schema?.quirks||schema?.known_quirks||schema?.knownQuirks||schema||{}).toLowerCase();
  const text=blob+' '+quirks;
  if((/unknown|unexpected|invalid|not allowed|unrecognized/.test(text) && /query/.test(text) && next.includes('query:')) || /use params|parameter.?params/.test(text))
    next=next.replace(/\bquery:/g,'params:');
  else if((/unknown|unexpected|invalid/.test(text) && /params/.test(text) && next.includes('params:')) || /use query/.test(text))
    next=next.replace(/\bparams:/g,'query:');
  if((/\bref\b/.test(text) && /sha|commit/.test(text) && next.includes('ref:')) || /path.?param.*sha/.test(text))
    next=next.replace(/\bref:/g,'sha:');
  else if(/\bsha\b/.test(text) && /ref/.test(text) && next.includes('sha:'))
    next=next.replace(/\bsha:/g,'ref:');
  if(/per_page/.test(text) && /perpage|camel/.test(text) && next.includes('per_page'))
    next=next.replace(/per_page/g,'perPage');
  if(/limit/.test(text) && /unknown|unexpected/.test(text) && next.includes('limit:'))
    next=next.replace(/limit:/g,'per_page:');
  if(next===code && /400|422|bad request|invalid param|unknown param|unexpected/.test(text)){
    if(next.includes('query:{')) next=next.replace(/\bquery:/g,'params:');
    else if(next.includes('params:{')) next=next.replace(/\bparams:/g,'query:');
    else if(next.includes('ref:')) next=next.replace(/\bref:/g,'sha:');
  }
  return next!==code?next:null;
}
export function serviceSummary(trace,hasKey){
  const rows=[
    ['GitHub',t=>t.service==='GitHub'||t.step==='Suspect commit'||t.step==='Recent commits'],
    ['OSV',t=>t.service==='OSV'],
    ['Exa',t=>t.service==='Exa'],
    ['Vercel',t=>t.service==='Vercel']
  ];
  const parts=rows.map(([name,match])=>{
    const steps=(trace||[]).filter(match);
    if(steps.some(t=>t.via==='Produck execute'&&t.status==='ok')) return name+' via Produck ✓';
    if(steps.some(t=>t.status==='ok'&&/fallback/i.test(t.via))) return name+' labelled fallback';
    if(!hasKey) return name+' labelled fallback';
    if(steps.some(t=>t.status==='fallback'||t.status==='error')) return name+' unavailable';
    return name+' not run';
  });
  const fallbacks=(trace||[]).filter(t=>t.status==='fallback'||t.status==='error').length;
  return parts.join(', ')+', fallbacks: '+fallbacks;
}
