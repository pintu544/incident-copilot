import {parseRepo,parseError,depsFromPatch,pickSuspect,deterministicHypotheses,validateHypotheses,buildTriageText,extractDiffEvidence,formatDiffEvidence,filterUpstream,advisoryNotes,stabilizeVerdict} from '../../../lib/incident.mjs';
import {buildExaExecuteCode,buildOsvExecuteCode,buildGithubCommitsCode,buildGithubCommitDetailCode,buildVercelDeploymentsCode,matchDeployments,executeBody,executeStatus,extractCommits,summarizeVercelDeployments} from '../../../lib/produck.mjs';
import {fetchJsonWithRetry,githubReadError,isRetryableStatus} from '../../../lib/http.mjs';
import {candidateList,rankCandidates,chooseCandidate,formatDiscoveryDetail,executeErrorText,isClientErrorStatus,rewriteExecuteCode,serviceSummary} from '../../../lib/discovery.mjs';
import {AsyncLocalStorage} from 'node:async_hooks';
export const runtime='nodejs'; export const maxDuration=60;
const als=new AsyncLocalStorage();
function requestDeadline(){return als.getStore()?.deadline}
const H={'User-Agent':'IncidentCopilot-Quackathon','Accept':'application/json'};
const hits=new Map();
function githubHeaders(){
  const token=process.env.GITHUB_TOKEN||process.env.GH_TOKEN;
  return token?{...H,Authorization:'Bearer '+token}:H;
}
async function j(url,opts={}){
  const headers=String(url).includes('api.github.com')?githubHeaders():H;
  const {data}=await fetchJsonWithRetry(url,opts,{retries:1,backoffMs:300,timeoutMs:12000,headers,errorPrefix:new URL(url).hostname,deadline:requestDeadline()});
  return data;
}
async function produck(path,body,onRetry){
  const key=process.env.PRODUCK_API_KEY; if(!key) return null;
  const {data}=await fetchJsonWithRetry('https://agentic.tryproduck.com'+path,{method:'POST',body:JSON.stringify(body)},{
    retries:1,backoffMs:400,timeoutMs:12000,onRetry,deadline:requestDeadline(),
    headers:{...H,'Authorization':'Bearer '+key,'Content-Type':'application/json'},
    errorPrefix:'Produck'
  });
  return data;
}
async function produckExecute(code,onRetry){
  let last=null;
  for(let attempt=0;attempt<=2;attempt++){
    const ex=await produck('/api/v1/execute',{code},onRetry);
    last=ex;
    const status=executeStatus(ex);
    if(status && isRetryableStatus(status) && attempt<2){
      const wait=400*2**attempt;
      onRetry?.({attempt:attempt+1,retries:2,status,wait,error:'Produck execute '+status});
      await new Promise(r=>setTimeout(r,wait));
      continue;
    }
    return ex;
  }
  return last;
}
async function produckGet(path,onRetry){
  const key=process.env.PRODUCK_API_KEY; if(!key) return null;
  const {data}=await fetchJsonWithRetry('https://agentic.tryproduck.com'+path,{method:'GET'},{
    retries:1,backoffMs:300,timeoutMs:10000,onRetry,deadline:requestDeadline(),
    headers:{...H,'Authorization':'Bearer '+key},
    errorPrefix:'Produck'
  });
  return data;
}
async function executeWithQuirk(code,routeId,label,onRetry,step){
  if(!code) return null;
  let ex=await produckExecute(code,onRetry);
  const status=executeStatus(ex);
  if(!isClientErrorStatus(status) || status===401 || status===403 || status===404) return ex;
  let schema=null;
  if(routeId){
    try{schema=await produckGet('/api/v1/routes/'+encodeURIComponent(routeId),onRetry);}catch{}
  }
  const errText=executeErrorText(ex);
  const fixed=rewriteExecuteCode(code,errText+' '+status,schema);
  step('Quirk loop',label,'Produck execute','fallback','Execute returned '+status+': '+errText.slice(0,180)+'. Read route schema'+(schema?' and known quirks.':'; schema unavailable.'));
  if(!fixed) return ex;
  ex=await produckExecute(fixed,onRetry);
  const ok=!!executeBody(ex);
  step('Quirk loop',label,'Produck execute',ok?'ok':'fallback','fixed and retried after 4xx. New status '+(executeStatus(ex)||'unknown')+'.');
  return ex;
}
export async function GET(){
  const produckConfigured=!!process.env.PRODUCK_API_KEY;
  return Response.json({
    ok:true,
    produckConfigured,
    produckAuth:produckConfigured?'configured':'missing',
    discordConfigured:!!process.env.DISCORD_WEBHOOK_URL
  });
}
export async function POST(req){
  const body=await req.json().catch(()=>({}));
  const repo=parseRepo(body.repo); const error=parseError(body.error);
  if(!repo) return Response.json({error:'Enter a GitHub repo as owner/repo.'},{status:400});
  if(!error.message) return Response.json({error:'Paste the production error / stack trace.'},{status:400});
  return als.run({deadline:Date.now()+48000},()=>analyze(req,body,repo,error));
}
async function analyze(req,body,repo,error){
  const ip=req.headers.get('x-forwarded-for')?.split(',')[0]||'local'; const now=Date.now();
  const recent=(hits.get(ip)||[]).filter(t=>now-t<600000);
  if(recent.length>=30) return Response.json({error:'Rate limit: try again in a few minutes.'},{status:429});
  recent.push(now); hits.set(ip,recent);
  const trace=[]; let n=0;
  const step=(s,service,via,status,detail)=>{const t={id:'t'+(++n),step:s,service,via,status,detail};trace.push(t);return t.id};
  const noteRetry=(label)=>(info)=>step('Produck retry',label,'Produck','fallback',label+' failed ('+(info.error||info.status)+'); retry '+info.attempt+'/'+info.retries+' after '+info.wait+'ms.');
  const hasKey=!!process.env.PRODUCK_API_KEY; const direct='Direct public API (labelled fallback)';
  const produckAuth=hasKey?'configured':'missing';
  step('Parse error','Code parser','Local code','ok','Message: '+error.message+(error.files.length?' · files: '+error.files.join(', '):'')+(error.packages.length?' · packages: '+error.packages.join(', '):''));
  step('Produck auth','Produck','Local config',hasKey?'ok':'fallback',hasKey?'PRODUCK_API_KEY is configured. Search/execute will run with this key; route auth_status is recorded below.':'PRODUCK_API_KEY is missing. Direct public APIs are used and labelled as fallbacks.');
  // Discover routes for every subtask via Produck search. Route IDs come from
  // ranked candidates, not a hardcoded ID table.
  const wanted=[
    ['commits','list recent commits for a github repository','github','/repos/{owner}/{repo}/commits',['/commits'],'GET'],
    ['commitDetail','get a github commit diff by ref','github','/repos/{owner}/{repo}/commits/{ref}',['/commits/{'],'GET'],
    ['osv','query osv for package vulnerabilities','osv','/v1/query',['/v1/query'],'POST'],
    ['exa','search the web for an upstream error report','exa','/search',['/search'],'POST'],
    ['vercel','list vercel deployments','vercel','/v7/deployments',['/deployments'],'GET']
  ];
  const routes={}; const routeAuth={}; const discovery=[];
  if(hasKey){
    await Promise.all(wanted.map(async([key,q,p,path,pathIncludes,method])=>{
      const hint={path,pathIncludes,method};
      const entry={task:key,query:q,provider:p,candidates:[],chosen:null,reason:''};
      try{
        try{
          const providerSearch=await produck('/api/v1/search',{query:q},noteRetry('Produck provider search '+key));
          const providers=rankCandidates(candidateList(providerSearch),{});
          if(providers.length){
            entry.providers=providers.slice(0,5).map(c=>({provider:c.provider||c.name||c.id,score:c.score??c._score,auth_status:c.auth_status}));
            step('Discover providers','Produck search','Produck search','ok',formatDiscoveryDetail(q,null,providers,chooseCandidate(providers,{})));
          }
        }catch(e){
          step('Discover providers','Produck search','Produck search','fallback',key+' provider ranking error '+e.message);
        }
        const s=await produck('/api/v1/search',{query:q,provider:p},noteRetry('Produck search '+p));
        const ranked=rankCandidates(candidateList(s),hint);
        const choice=chooseCandidate(ranked,hint);
        entry.candidates=choice.shown.map(c=>({routeId:c.routeId,provider:c.provider||p,method:c.method,path:c.path,auth_status:c.auth_status,score:c.score??null}));
        entry.reason=choice.reason;
        if(choice.chosen?.routeId){
          routes[key]=choice.chosen.routeId;
          routeAuth[key]={auth_status:choice.chosen.auth_status,path:choice.chosen.path,routeId:choice.chosen.routeId,method:choice.chosen.method};
          entry.chosen=routeAuth[key];
          step('Discover routes','Produck search','Produck search','ok',formatDiscoveryDetail(q,p,ranked,choice));
        } else {
          routeAuth[key]={auth_status:ranked.some(c=>c.auth_status==='connect_required')?'connect_required':'unavailable',path};
          step('Discover routes','Produck search','Produck search','fallback',formatDiscoveryDetail(q,p,ranked,choice));
        }
      }catch(e){
        routeAuth[key]={auth_status:'error',path};
        entry.reason='search error '+e.message;
        step('Discover routes','Produck search','Produck search','fallback',key+' search error '+e.message);
      }
      discovery.push(entry);
    }));
    discovery.sort((a,b)=>wanted.findIndex(w=>w[0]===a.task)-wanted.findIndex(w=>w[0]===b.task));
    const missing=wanted.filter(([k])=>!routes[k]).length;
    step('Discover services','Produck search','Produck search',missing?'fallback':'ok','Dynamic discovery finished for '+wanted.length+' subtasks. Execute uses the routeIds chosen above, not a hardcoded ID table.');
  } else {
    step('Discover services','Produck search',direct,'fallback','No PRODUCK_API_KEY — direct public APIs used, honestly labelled.');
  }
  // GitHub commits: try Produck execute, retry 5xx/timeouts, then labelled fallback.
  let commits=[];
  if(hasKey){
    try{const ex=await executeWithQuirk(buildGithubCommitsCode(repo,routes.commits),routes.commits,'GitHub commits',noteRetry('GitHub commits execute'),step);const list=extractCommits(executeBody(ex));
      if(list?.length){commits=list;step('Recent commits','GitHub','Produck execute','ok',list.length+' commits via Produck execute (authenticated GitHub route).');}
      else step('Recent commits','GitHub','Produck execute','fallback','Produck execute returned '+(executeStatus(ex)||ex?.error||'no result')+' → labelled fallback to direct GitHub API.');
    }catch(e){step('Recent commits','GitHub','Produck execute','fallback','Produck execute '+e.message+' → labelled fallback to direct GitHub API.')}
  }
  if(!commits.length){
    try{commits=await j('https://api.github.com/repos/'+repo+'/commits?per_page=10');
      if(!Array.isArray(commits)||!commits.length) throw Object.assign(new Error('api.github.com 404'),{status:404});
      step('Recent commits','GitHub',direct,'ok',commits.length+' recent commits on '+repo+(process.env.GITHUB_TOKEN||process.env.GH_TOKEN?' (optional GitHub token on labelled fallback).':'.'));
    }catch(e){
      const friendly=githubReadError(repo,e);
      step('Recent commits','GitHub',direct,'error',friendly.error);
      return Response.json({error:friendly.error,trace,produckConfigured:hasKey,produckAuth},{status:friendly.status});
    }
  }
  // Commit details (files + patches) for the newest 6, in parallel.
  let detailProduck=0,detailDirect=0,detailOk=0;
  const detailed=await Promise.all(commits.slice(0,6).map(async c=>{
    const base={sha:c.sha,message:(c.commit?.message||'').split('\n')[0],date:c.commit?.author?.date,url:c.html_url,parents:(c.parents||[]).map(x=>x.sha),files:[],deps:[],patches:[]};
    let d=null,via=direct;
    if(hasKey&&routes.commitDetail){try{const ex=await executeWithQuirk(buildGithubCommitDetailCode(repo,c.sha,routes.commitDetail),routes.commitDetail,'GitHub commit diff',noteRetry('GitHub commit diff execute'),step);d=executeBody(ex);if(d?.files)via='Produck execute';}catch{}}
    if(!d?.files){try{d=await j('https://api.github.com/repos/'+repo+'/commits/'+c.sha);via=direct;}catch{return {...base,detailMissing:true}}}
    if(via==='Produck execute') detailProduck++; else detailDirect++;
    detailOk++;
    const files=d.files||[];
    return {...base,parents:(d.parents||base.parents.map(sha=>({sha}))).map(x=>x.sha),files:files.map(f=>f.filename),
      patches:files.map(f=>({filename:f.filename,patch:f.patch||''})),
      deps:files.filter(f=>f.filename.endsWith('package.json')).flatMap(f=>depsFromPatch(f.patch))};
  }));
  const suspect=pickSuspect(detailed,error.files);
  const parentSha=suspect?.parents?.[0]; const rollback=suspect&&parentSha?(detailed.find(c=>c.sha===parentSha)||{sha:parentSha,message:'parent of suspect commit (verified ancestry)',url:'https://github.com/'+repo+'/commit/'+parentSha}):null;
  const diffEvidence=suspect?extractDiffEvidence(suspect,error.files):[];
  const diffText=formatDiffEvidence(diffEvidence);
  const detailVia=detailProduck&&detailDirect?'Produck execute + labelled fallback':detailProduck?'Produck execute':direct;
  const suspectCite=step('Suspect commit','GitHub commit diffs',detailVia,suspect?'ok':'fallback',
    suspect?suspect.sha.slice(0,7)+' "'+suspect.message+'" — '+suspect.why.join('; ')+(diffText?' · diff '+diffText:'')+(rollback?' · rollback parent '+rollback.sha.slice(0,7):'')+' ('+detailProduck+' commit diffs via Produck, '+detailDirect+' via labelled fallback)':(detailOk?'No recent commit touches the implicated files or dependencies.':'Commit diffs unavailable — suspect evidence missing, not verified absent.'));
  // OSV for deps changed in suspect commit + packages named in stack.
  const depMap=new Map();
  for(const d of suspect?.deps||[]) depMap.set(d.name,d);
  for(const p of error.packages) if(!depMap.has(p)) depMap.set(p,{name:p,version:null});
  const vulns=[]; let upstream=[]; let droppedUpstream=[]; let relatedReading=[];
  const osvTask=async()=>{
    if(!depMap.size){step('Vulnerabilities','OSV',direct,'fallback','No changed/named dependency to check — nothing invented.');return}
    await Promise.all([...depMap.values()].slice(0,4).map(async dep=>{
      let osv=null,via=direct,note='';
      if(hasKey){try{const ex=await executeWithQuirk(buildOsvExecuteCode(dep.name,dep.version,routes.osv),routes.osv,'OSV query',noteRetry('OSV execute'),step);osv=executeBody(ex);
        if(osv&&!osv.code) via='Produck execute'; else {osv=null;note='Produck execute returned '+(executeStatus(ex)||'no result')+', labelled direct OSV fallback. ';}
      }catch(e){note='Produck execute error '+e.message+', labelled direct OSV fallback. '}}
      try{if(!osv) osv=await j('https://api.osv.dev/v1/query',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({package:{name:dep.name,ecosystem:'npm'},...(dep.version?{version:dep.version}:{})})});
        const ids=(osv.vulns||[]).map(v=>v.id);
        const cite=step('Vulnerabilities','OSV',via,'ok',note+dep.name+(dep.version?'@'+dep.version:'')+': '+ids.length+' known vulnerabilities'+(ids.length?' ('+ids.slice(0,4).join(', ')+')':'')+'. Advisory note only, not ranked as the runtime cause.');
        vulns.push({name:dep.name,version:dep.version,count:ids.length,ids:ids.slice(0,5),citations:[cite]});
      }catch(e){step('Vulnerabilities','OSV',via,'error',note+e.message)}
    }));
  };
  const mergeRelated=(items)=>{
    const seen=new Set(relatedReading.map(r=>(r.url||'')+'|'+(r.title||'')));
    for(const item of items||[]){
      const key=(item.url||'')+'|'+(item.title||'');
      if(seen.has(key)) continue;
      seen.add(key); relatedReading.push(item); droppedUpstream.push(item);
    }
  };
  const applyUpstream=(results,citeStep)=>{
    const filtered=filterUpstream(results,{repo,error,suspect});
    mergeRelated(filtered.related);
    upstream=filtered.kept;
    if(filtered.kept.length) step(citeStep,'Exa','Produck execute','ok','Kept '+filtered.kept.length+' relevant hit(s): '+filtered.kept.map(u=>u.title).join(' · ')+(filtered.related.length?' · '+filtered.related.length+' hit(s) moved to related reading.':''));
    else if(results.length) step(citeStep,'Exa','Produck execute','ok','Search ran; '+results.length+' hit(s) moved to related reading because they lacked a strong match for the repo, failing file, stack symbol, or dependency.');
    else step(citeStep,'Exa','Produck execute','ok','Exa search ran; no results for this error string.');
  };
  const exaTask=async()=>{ if(!hasKey) return;
    if(!routes.exa){step('Upstream check','Exa','Produck execute','fallback','No usable Exa route was discovered — Exa not run.');return}
    try{const ex=await executeWithQuirk(buildExaExecuteCode(error.message+' '+(error.files[0]||'')+' '+(repo.split('/')[1]||''),routes.exa),routes.exa,'Exa search',noteRetry('Exa execute'),step);
      if(!ex){step('Upstream check','Exa','Produck execute','fallback','Exa execute did not run.');return}
      const b=executeBody(ex);
      if(b?.results?.length) applyUpstream(b.results.slice(0,5).map(r=>({title:r.title,url:r.url,snippet:r.text||r.snippet||''})),'Upstream check');
      else if(b) step('Upstream check','Exa','Produck execute','ok','Exa search ran; no results for this error string.');
      else step('Upstream check','Exa','Produck execute','fallback','Exa via Produck returned '+(executeStatus(ex)||'no result')+'.');
    }catch(e){step('Upstream check','Exa','Produck execute','error',e.message)} };
  const hnTask=async()=>{
    try{const hn=await j('https://hn.algolia.com/api/v1/search?query='+encodeURIComponent(error.message.slice(0,80))+'&tags=story&hitsPerPage=3');
      const hitsHn=(hn.hits||[]).map(h=>({title:h.title,url:h.url||'https://news.ycombinator.com/item?id='+h.objectID}));
      const filtered=filterUpstream(hitsHn,{repo,error,suspect});
      mergeRelated(filtered.related);
      step('Upstream check','Hacker News',direct,'ok',hn.nbHits+' HN stories match the error text; '+filtered.kept.length+' kept as relevant.');
      if(!upstream.length) upstream=filtered.kept;
    }catch(e){step('Upstream check','Hacker News',direct,'error',e.message)} };
  const ghDeployTask=async()=>{
    try{const deps=await j('https://api.github.com/repos/'+repo+'/deployments?per_page=3');
      step('Deployments','GitHub Deployments',direct,'ok',deps.length?deps.map(d=>d.environment+' @ '+String(d.sha).slice(0,7)).join(' · '):'No GitHub deployments recorded for this repo.');
    }catch(e){step('Deployments','GitHub Deployments',direct,'error',githubReadError(repo,e,'deployments').error)} };
  const vercelTask=async()=>{ if(!hasKey) return;
    try{const ex=await executeWithQuirk(buildVercelDeploymentsCode(routes.vercel),routes.vercel,'Vercel deployments',noteRetry('Vercel execute'),step);const b=executeBody(ex);
      const summary=summarizeVercelDeployments(b,repo);
      if(summary) step('Deployments','Vercel','Produck execute','ok','Vercel deployments matching '+repo+' via Produck: '+summary);
      else if(b) step('Deployments','Vercel','Produck execute','ok','Vercel via Produck returned deployments, none matching '+repo+' exactly — unrelated account deployments withheld.');
      else step('Deployments','Vercel','Produck execute','fallback','Vercel via Produck returned '+(executeStatus(ex)||ex?.error||'no result')+'; labelled unavailable, never faked.');
    }catch(e){step('Deployments','Vercel','Produck execute','fallback','Vercel via Produck failed: '+e.message+'; labelled unavailable, never faked.')} };
  await Promise.all([osvTask(),exaTask(),hnTask(),ghDeployTask(),vercelTask()]);
  const relevantUpstream=upstream;
  const advisories=advisoryNotes(vulns);
  const publicSuspect=suspect?{sha:suspect.sha,message:suspect.message,date:suspect.date,url:suspect.url,parents:suspect.parents,files:suspect.files,deps:suspect.deps,score:suspect.score,why:suspect.why,diffEvidence}:null;
  const publicCommits=detailed.map(({patches,...c})=>c);
  // Synthesis: rule-based ranking is authoritative; Nebius may explain, never reorder.
  const detailMissing=detailed.filter(c=>c.detailMissing).length;
  if(detailMissing) step('Commit details','GitHub commit diffs',detailVia,'fallback','Partial evidence — '+(detailed.length-detailMissing)+'/'+detailed.length+' commit details available; confidence capped, verify before rollback.');
  const ev={partialEvidence:detailMissing?{missing:detailMissing,total:detailed.length}:null,suspect:publicSuspect,suspectCitations:[suspectCite],vulns,upstream:relevantUpstream,relevantUpstream,upstreamCitations:trace.filter(t=>t.step==='Upstream check'&&t.status==='ok').map(t=>t.id),rollback,error,errorFiles:error.files,diffEvidence};
  let hypotheses=deterministicHypotheses(ev);
  let synthesis='Rule-based ranking (suspect commit first; advisories kept separate; every claim cites a trace step)';
  if(process.env.NEBIUS_API_KEY){
    try{const r=await fetch('https://api.studio.nebius.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+process.env.NEBIUS_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({model:'Qwen/Qwen3-30B-A3B-Instruct-2507',temperature:0,messages:[
        {role:'system',content:'You explain incident evidence. Ranking is already decided: the suspect commit is first. Reply with JSON only: {"hypotheses":[{"title":str,"confidence":"high|medium|low","kind":"fact|hypothesis","citations":["t1"],"detail":str}]}. Explain the suspect commit with concrete before/after diff evidence and the rollback parent. Do not restate the error as a cause. Do not treat dependency CVEs as the runtime cause. Do not call unrelated search hits a pattern. A claim may be kind=fact only when the cited trace step contains that evidence. Never invent facts.'},
        {role:'user',content:JSON.stringify({error,repo,suspect:publicSuspect,rollback,diffEvidence,advisories,relevantUpstream,droppedUpstream:droppedUpstream.map(u=>u.title),trace:trace.map(t=>({id:t.id,step:t.step,service:t.service,status:t.status,detail:t.detail}))})}]}),
      signal:AbortSignal.timeout(Math.max(1000,Math.min(20000,(requestDeadline()||Date.now()+20000)-Date.now())))});
      const jj=await r.json().catch(()=>({}));
      const txt=jj.choices?.[0]?.message?.content||'';
      const parsed=JSON.parse(txt.slice(txt.indexOf('{'),txt.lastIndexOf('}')+1));
      const validated=validateHypotheses(parsed.hypotheses,trace.map(t=>t.id));
      if(validated){
        hypotheses=stabilizeVerdict(validated,ev,trace);
        synthesis='Nebius explanation, rule-based ranking, citations validated against trace';
        step('Synthesis','Nebius','Direct API','ok','Nebius explained the ranked verdict; order stays rule-based with the suspect commit first.');
      } else step('Synthesis','Nebius','Direct API','fallback','Nebius output failed citation validation → rule-based synthesis used.');
    }catch(e){step('Synthesis','Nebius','Direct API','fallback','Nebius unavailable ('+e.message+') → rule-based synthesis used.')}
  } else {
    step('Synthesis','Rules','Local code','ok','No NEBIUS_API_KEY — deterministic ranking used.');
  }
  if(!hypotheses?.length) hypotheses=deterministicHypotheses(ev);
  const summary=serviceSummary(trace,hasKey);
  step('Service summary','Produck execute','Local code','ok',summary);
  const data={repo,error,suspect:publicSuspect,rollback,commits:publicCommits,vulns,advisories,upstream:relevantUpstream,droppedUpstream,relatedReading,diffEvidence,hypotheses,synthesis,trace,discovery,serviceSummary:summary,
    discordConfigured:!!process.env.DISCORD_WEBHOOK_URL,produckConfigured:hasKey,produckAuth,routeAuth};
  data.triageText=buildTriageText(data);
  return Response.json(data);
}
