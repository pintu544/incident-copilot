export function parseRepo(input){
  const s=String(input||'').trim();
  const m=s.match(/github\.com[/:]([\w.-]+)\/([\w.-]+)/)||s.match(/^([\w.-]+)\/([\w.-]+)$/);
  if(!m) return null;
  return m[1]+'/'+m[2].replace(/\.git$/,'');
}
export function parseError(text){
  const t=String(text||'').slice(0,8000);
  const lines=t.split('\n').map(x=>x.trim()).filter(Boolean);
  const message=(lines.find(l=>/(Error|Exception|panic|failed|timeout)/i.test(l))||lines[0]||'').slice(0,300);
  const files=[...new Set([...t.matchAll(/([\w./-]+\.(?:js|ts|tsx|jsx|py|go|rb|java|php))(?::\d+)?/g)].map(m=>m[1].replace(/^\.?\//,'')))].slice(0,8);
  const packages=[...new Set([...t.matchAll(/node_modules\/((?:@[\w.-]+\/)?[\w.-]+)/g)].map(m=>m[1]))].slice(0,8);
  return {message,files,packages};
}
// Extract dependency name@version added in a package.json patch.
export function depsFromPatch(patch){
  const out=[];
  for(const line of String(patch||'').split('\n')){
    if(!line.startsWith('+')||line.startsWith('+++')) continue;
    for(const m of line.matchAll(/"((?:@[\w.-]+\/)?[\w.-]+)"\s*:\s*"[\^~>=< ]*([\d][\w.+-]*)"/g))
      if(!['name','version','description'].includes(m[1]) && !out.some(d=>d.name===m[1])) out.push({name:m[1],version:m[2]});
  }
  return out;
}
export function pickSuspect(commits,errorFiles){
  // commits: newest first, each {sha,message,files:[names]}
  const scored=commits.map((c,i)=>{
    let score=0; const why=[];
    for(const f of c.files||[]){
      if(errorFiles.some(ef=>f.endsWith(ef)||ef.endsWith(f))){score+=50;why.push('touches '+f+' from the stack trace');}
      if(f==='package.json'||f.endsWith('package-lock.json')){score+=25;why.push('changes dependencies ('+f+')');}
    }
    if(/\b(bump|upgrade|update|deps?|dependency)\b/i.test(c.message)){score+=10;why.push('dependency-change commit message');}
    score+=Math.max(0,10-i); // recency, small
    return {...c,score,why};
  }).sort((a,b)=>b.score-a.score);
  return scored[0] && scored[0].score>=25 ? scored[0] : null;
}
export function deterministicHypotheses(ev){
  const h=[];
  if(ev.suspect) h.push({title:'Recent commit '+ev.suspect.sha.slice(0,7)+' introduced the break',confidence:ev.suspect.score>=60?'high':'medium',kind:'hypothesis',citations:ev.suspectCitations||[],detail:ev.suspect.why.join('; ')});
  for(const v of ev.vulns||[]) if(v.count>0) h.push({title:v.name+'@'+v.version+' has '+v.count+' known vulnerabilities',confidence:'high',kind:'fact',citations:v.citations||[],detail:(v.ids||[]).join(', ')});
  if(ev.upstream?.length) h.push({title:'Possible upstream issue reported externally',confidence:'low',kind:'hypothesis',citations:ev.upstreamCitations||[],detail:ev.upstream[0].title});
  if(!h.length) h.push({title:'No evidence found in recent commits or advisories',confidence:'low',kind:'fact',citations:ev.suspectCitations||[],detail:'Widen the time window or check deploy logs manually.'});
  return h;
}
export function validateHypotheses(list,traceIds){
  if(!Array.isArray(list)) return null;
  const ok=list.filter(h=>h&&typeof h.title==='string'&&['high','medium','low'].includes(h.confidence)&&['fact','hypothesis'].includes(h.kind)&&Array.isArray(h.citations)&&h.citations.length&&h.citations.every(c=>traceIds.includes(c)));
  return ok.length?ok.slice(0,5):null;
}
export function buildTriageText(d){
  const lines=['🚨 Incident triage — '+d.repo,'Error: '+d.error.message];
  if(d.suspect) lines.push('Suspect commit: '+d.suspect.sha.slice(0,7)+' '+d.suspect.message);
  if(d.rollback) lines.push('Rollback recommendation: revert to '+d.rollback.sha.slice(0,7)+' ('+d.rollback.message+') — human approval required, nothing auto-executed.');
  for(const h of d.hypotheses||[]) lines.push('- ['+h.kind+'/'+h.confidence+'] '+h.title);
  lines.push('Evidence trace: '+d.trace.filter(t=>t.status==='ok').length+' ok / '+d.trace.length+' steps via Produck search/execute + labelled fallbacks.');
  return lines.join('\n');
}
export function isDiscordWebhook(url){
  try{const u=new URL(url);return u.protocol==='https:'&&(u.hostname==='discord.com'||u.hostname==='discordapp.com')&&u.pathname.startsWith('/api/webhooks/');}catch{return false}
}
