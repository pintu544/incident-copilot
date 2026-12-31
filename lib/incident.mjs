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
  const symbols=[...new Set([
    ...[...t.matchAll(/\bat\s+(?:(?:async|new)\s+)?(?:[A-Za-z_$][\w$]*\.)*([A-Za-z_$][\w$]*)\s*\(/g)].map(m=>m[1]),
    ...[...t.matchAll(/reading ['"]([^'"]+)['"]/g)].map(m=>m[1])
  ])].slice(0,12);
  return {message,files,packages,symbols};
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
  }).sort((a,b)=>b.score-a.score||String(a.sha).localeCompare(String(b.sha)));
  return scored[0] && scored[0].score>=25 ? scored[0] : null;
}
function patchLines(patch,sign){
  const out=[];
  for(const line of String(patch||'').split('\n')){
    if(line.startsWith('+++')||line.startsWith('---')||line.startsWith('@@')) continue;
    if(line.startsWith(sign)){
      const text=line.slice(1).trim();
      if(text) out.push(text);
    }
  }
  return out;
}
export function extractDiffEvidence(suspect,errorFiles=[]){
  const patches=suspect?.patches||[];
  const relevant=patches.filter(f=>{
    const name=f.filename||f.file||'';
    return errorFiles.some(ef=>name.endsWith(ef)||ef.endsWith(name))||name==='package.json'||name.endsWith('package-lock.json');
  });
  const snippets=relevant.map(f=>({
    file:f.filename||f.file,
    before:patchLines(f.patch,'-').slice(0,8),
    after:patchLines(f.patch,'+').slice(0,8)
  })).filter(s=>s.before.length||s.after.length);
  const stack=new Set((errorFiles||[]).map(f=>f.toLowerCase()));
  return snippets.sort((a,b)=>{
    const as=stack.has(String(a.file).toLowerCase())||[...stack].some(f=>String(a.file).toLowerCase().endsWith(f))?0:1;
    const bs=stack.has(String(b.file).toLowerCase())||[...stack].some(f=>String(b.file).toLowerCase().endsWith(f))?0:1;
    return as-bs || String(a.file).localeCompare(String(b.file));
  });
}
function clipLine(s){const t=String(s||'');return t.length>140?t.slice(0,137)+'...':t}
export function formatDiffEvidence(snippets){
  return (snippets||[]).map(s=>{
    const before=s.before?.length?'before: '+s.before.map(clipLine).join(' | '):'';
    const after=s.after?.length?'after: '+s.after.map(clipLine).join(' | '):'';
    return s.file+': '+[before,after].filter(Boolean).join(' → ');
  }).join(' · ');
}
const GENERIC_TOKENS=new Set(['typeerror','error','cannot','read','properties','undefined','reading','null','exception','failed','with','from','this','that','when','using','flag','bug','issue']);
function camelParts(symbol){
  return String(symbol||'').replace(/([a-z])([A-Z])/g,'$1 $2').split(/\s+/).map(s=>s.toLowerCase()).filter(s=>s.length>=4&&!GENERIC_TOKENS.has(s));
}
export function relevanceNeedles(repo,error,suspect){
  const repoName=String(repo||'').toLowerCase().split('/')[1]||'';
  const files=(error?.files||[]).flatMap(f=>{
    const base=f.split('/').pop()||'';
    return [f.toLowerCase(), base.toLowerCase()];
  });
  const stems=new Set((error?.files||[]).map(f=>(f.split('/').pop()||'').replace(/\.[^.]+$/,'').toLowerCase()));
  const fullSymbols=(error?.symbols||[]).map(s=>String(s).toLowerCase()).filter(s=>s.length>=4&&!GENERIC_TOKENS.has(s)&&!stems.has(s));
  const fragments=(error?.symbols||[]).flatMap(camelParts).filter(p=>!stems.has(p));
  const pkgs=[...(error?.packages||[]),...((suspect?.deps||[]).map(d=>d.name))].map(p=>String(p).toLowerCase());
  const strong=[...new Set([String(repo||'').toLowerCase(),repoName,...files,...fullSymbols.filter(s=>s.length>=5),...pkgs].filter(t=>t&&t.length>=4&&!GENERIC_TOKENS.has(t)))];
  const weak=[...new Set([...fullSymbols.filter(s=>s.length<5),...fragments].filter(s=>s.length>=4&&!GENERIC_TOKENS.has(s)&&!strong.includes(s)))];
  return {strong,weak,all:[...new Set([...strong,...weak])]};
}
export function filterUpstream(results,ctx={}){
  const needles=relevanceNeedles(ctx.repo,ctx.error,ctx.suspect);
  const kept=[],demoted=[],dropped=[];
  for(const r of results||[]){
    const hay=(String(r.title||'')+' '+String(r.url||'')+' '+String(r.snippet||'')).toLowerCase();
    if(needles.strong.some(n=>hay.includes(n))) kept.push(r);
    else if(needles.weak.some(n=>hay.includes(n))) demoted.push(r);
    else dropped.push(r);
  }
  return {kept,demoted,dropped,needles:needles.all,related:[...demoted,...dropped]};
}
export function advisoryNotes(vulns){
  return (vulns||[]).filter(v=>v.count>0).map(v=>({
    title:v.name+(v.version?'@'+v.version:'')+' has '+v.count+' known '+(v.count===1?'advisory':'advisories'),
    detail:(v.ids||[]).join(', ')+(v.ids?.length?'. ':'')+'Security advisory note only — not treated as the runtime cause of this error.',
    citations:v.citations||[],
    kind:'advisory'
  }));
}
export function deterministicHypotheses(ev){
  const h=[];
  if(ev.suspect){
    const sha=ev.suspect.sha.slice(0,7);
    const snippets=ev.diffEvidence||extractDiffEvidence(ev.suspect,ev.errorFiles||ev.error?.files||[]);
    const evidence=formatDiffEvidence(snippets);
    const rollback=ev.rollback?.sha?ev.rollback.sha.slice(0,7):null;
    const errorFiles=ev.errorFiles||ev.error?.files||[];
    const files=(ev.suspect.files||[]).filter(f=>errorFiles.some(ef=>f.endsWith(ef)||ef.endsWith(f))||f==='package.json')
      .sort((a,b)=>Number(a==='package.json')-Number(b==='package.json')||a.localeCompare(b));
    const hasPatch=snippets.some(s=>s.before.length||s.after.length);
    h.push({
      title:'Suspect commit '+sha+' changed '+(files.join(', ')||'implicated files')+(rollback?'; rollback target '+rollback:''),
      confidence:ev.partialEvidence?'medium':(hasPatch&&ev.suspect.score>=60?'high':(ev.suspect.score>=60?'high':'medium')),
      kind:hasPatch?'fact':'hypothesis',
      citations:ev.suspectCitations||[],
      detail:[
        ev.partialEvidence?'Partial evidence — '+(ev.partialEvidence.total-ev.partialEvidence.missing)+'/'+ev.partialEvidence.total+' commit details available; verify before rollback.':'',
        '"'+ev.suspect.message+'"',
        evidence||ev.suspect.why.join('; '),
        rollback?'Rollback to verified parent '+rollback+(ev.rollback.message?' ('+ev.rollback.message+')':'')+'.':''
      ].filter(Boolean).join(' ')
    });
  }
  if(ev.relevantUpstream?.length) h.push({
    title:'Related upstream report mentions this repo or stack file',
    confidence:'low',kind:'hypothesis',
    citations:ev.upstreamCitations||[],
    detail:ev.relevantUpstream[0].title
  });
  if(!h.length) h.push({title:'No evidence found in recent commits or advisories',confidence:'low',kind:'hypothesis',citations:ev.suspectCitations||[],detail:'Widen the time window or check deploy logs manually.'});
  return h;
}
export function validateHypotheses(list,traceIds){
  if(!Array.isArray(list)) return null;
  const ok=list.filter(h=>h&&typeof h.title==='string'&&['high','medium','low'].includes(h.confidence)&&['fact','hypothesis'].includes(h.kind)&&Array.isArray(h.citations)&&h.citations.length&&h.citations.every(c=>traceIds.includes(c)));
  return ok.length?ok.slice(0,5):null;
}
export function isErrorRestatement(h,errorMessage){
  const blob=((h?.title||'')+' '+(h?.detail||'')).toLowerCase();
  if(/error occurs because|directly indicates|attempts to call|restates the error|the error message/.test(blob)) return true;
  const msg=String(errorMessage||'').toLowerCase().slice(0,48);
  if(msg && blob.includes(msg) && !/commit|diff|before:|after:|rollback|suspect/.test(blob)) return true;
  return false;
}
export function isAdvisoryCause(h){
  const blob=((h?.title||'')+' '+(h?.detail||'')).toLowerCase();
  return /vulnerabilit|ghsa-|cve-|known advisor/.test(blob) && !/suspect commit|changed /.test(blob);
}
export function factSupported(h,trace){
  if(h?.kind!=='fact') return true;
  const cited=(trace||[]).filter(t=>(h.citations||[]).includes(t.id));
  if(!cited.length) return false;
  if(cited.every(t=>t.step==='Parse error'||t.step==='Upstream check')) return false;
  const supporting=cited.filter(t=>t.status==='ok' && /suspect commit|commit diffs|vulnerabilit|recent commits/i.test(t.step+' '+t.service));
  if(!supporting.length) return false;
  const blob=supporting.map(t=>String(t.detail||'')).join(' ').toLowerCase();
  const title=String(h.title||'').toLowerCase();
  if(/suspect commit|changed /.test(title)) return /diff|before:|after:|commit|checkout|package\.json/.test(blob);
  return blob.length>0;
}
export function sanitizeLlmHypotheses(list,ev,trace){
  if(!Array.isArray(list)) return [];
  return list.filter(h=>{
    if(!h||typeof h.title!=='string') return false;
    if(isErrorRestatement(h,ev?.error?.message)) return false;
    if(isAdvisoryCause(h)) return false;
    if(/upstream|pattern/i.test(h.title) && !(ev?.relevantUpstream||[]).length) return false;
    if(h.kind==='fact' && !factSupported(h,trace)) return false;
    return true;
  });
}
export function stabilizeVerdict(llmList,ev,trace){
  const ranked=deterministicHypotheses(ev);
  const clean=sanitizeLlmHypotheses(llmList||[],ev,trace);
  const sha=ev?.suspect?.sha?ev.suspect.sha.slice(0,7):'';
  return ranked.map((base,i)=>{
    const llm=clean.find(h=>{
      const blob=(h.title+' '+(h.detail||''));
      if(i===0&&sha) return blob.includes(sha);
      return false;
    });
    if(typeof llm?.detail!=='string'||!llm.detail) return base;
    const allowedShas=new Set([sha,ev?.rollback?.sha?.slice(0,7)].filter(Boolean));
    const foreignShas=(llm.detail.match(/\b[0-9a-f]{7,40}\b/gi)||[]).filter(x=>!allowedShas.has(x.slice(0,7).toLowerCase())&&/[a-f]/i.test(x)&&/\d/.test(x));
    if(foreignShas.length) return base;
    if(base.kind==='fact' && (llm.kind!=='fact' || !factSupported(llm,trace))) return base;
    if(i===0 && /\bmay have\b|\bcould have\b/i.test(llm.detail) && !/before:|after:|_\.get|rollback/i.test(llm.detail)) return base;
    const cites=[...new Set([...(base.citations||[]),...(llm.citations||[])])].filter(c=>(trace||[]).some(t=>t.id===c));
    return {...base,detail:llm.detail,citations:cites.length?cites:base.citations};
  });
}
export function buildTriageText(d){
  const lines=['🚨 Incident triage — '+d.repo,'Error: '+d.error.message];
  if(d.suspect) lines.push('Suspect commit: '+d.suspect.sha.slice(0,7)+' '+d.suspect.message);
  if(d.rollback) lines.push('Rollback recommendation: revert to '+d.rollback.sha.slice(0,7)+' ('+d.rollback.message+') — human approval required, nothing auto-executed.');
  for(const h of d.hypotheses||[]) lines.push('- ['+h.kind+'/'+h.confidence+'] '+h.title);
  for(const a of d.advisories||[]) lines.push('- [advisory] '+a.title);
  lines.push('Evidence trace: '+d.trace.filter(t=>t.status==='ok').length+' ok / '+d.trace.length+' steps via Produck search/execute + labelled fallbacks.');
  return lines.join('\n');
}
export function isDiscordWebhook(url){
  try{const u=new URL(url);return u.protocol==='https:'&&(u.hostname==='discord.com'||u.hostname==='discordapp.com')&&u.pathname.startsWith('/api/webhooks/');}catch{return false}
}
