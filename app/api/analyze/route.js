import {parseRepo,parseError,depsFromPatch,pickSuspect,deterministicHypotheses,validateHypotheses,buildTriageText} from '../../../lib/incident.mjs';
import {buildExaExecuteCode,buildOsvExecuteCode,buildGithubCommitsCode,buildVercelDeploymentsCode,executeBody,summarizeVercelDeployments} from '../../../lib/produck.mjs';
export const runtime='nodejs'; export const maxDuration=60;
const H={'User-Agent':'IncidentCopilot-Quackathon','Accept':'application/json'};
const hits=new Map();
async function j(url,opts={}){const r=await fetch(url,{...opts,headers:{...H,...(opts.headers||{})},signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error(new URL(url).hostname+' '+r.status);return r.json()}
async function produck(path,body){
  const key=process.env.PRODUCK_API_KEY; if(!key) return null;
  const r=await fetch('https://agentic.tryproduck.com'+path,{method:'POST',headers:{...H,'Authorization':'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  const data=await r.json().catch(()=>({})); if(!r.ok) throw new Error('Produck '+r.status+(data.error?' '+data.error:'')); return data;
}
export async function GET(){return Response.json({ok:true,produckConfigured:!!process.env.PRODUCK_API_KEY,discordConfigured:!!process.env.DISCORD_WEBHOOK_URL})}
export async function POST(req){
  const body=await req.json().catch(()=>({}));
  const repo=parseRepo(body.repo); const error=parseError(body.error);
  if(!repo) return Response.json({error:'Enter a GitHub repo as owner/repo.'},{status:400});
  if(!error.message) return Response.json({error:'Paste the production error / stack trace.'},{status:400});
  const ip=req.headers.get('x-forwarded-for')?.split(',')[0]||'local'; const now=Date.now();
  const recent=(hits.get(ip)||[]).filter(t=>now-t<600000);
  if(recent.length>=30) return Response.json({error:'Rate limit: try again in a few minutes.'},{status:429});
  recent.push(now); hits.set(ip,recent);
  const trace=[]; let n=0;
  const step=(s,service,via,status,detail)=>{const t={id:'t'+(++n),step:s,service,via,status,detail};trace.push(t);return t.id};
  const hasKey=!!process.env.PRODUCK_API_KEY; const direct='Direct public API (labelled fallback)';
  step('Parse error','Code parser','Local code','ok','Message: '+error.message+(error.files.length?' · files: '+error.files.join(', '):'')+(error.packages.length?' · packages: '+error.packages.join(', '):''));
  // Discover routes for every subtask in parallel via Produck search.
  const wanted=[['list commits','github','/repos/{owner}/{repo}/commits'],['query','osv','/v1/query'],['search','exa','/search'],['list deployments','vercel','/v7/deployments']];
  if(hasKey){
    const found=await Promise.all(wanted.map(async([q,p,path])=>{
      try{const s=await produck('/api/v1/search',{query:q,provider:p});const c=(s?.candidates||[]).find(x=>x.path===path);return c?c.routeId+' ['+(c.auth_status||'unknown')+']':p+' route not found';}
      catch(e){return p+' search error '+e.message}
    }));
    step('Discover services','Produck search','Produck search','ok','Agent picked routes per subtask: '+found.join(' · '));
  } else step('Discover services','Produck search',direct,'fallback','No PRODUCK_API_KEY — direct public APIs used, honestly labelled.');
  // GitHub commits: try Produck execute, surface quirk, fall back direct.
  let commits=[];
  if(hasKey){
    try{const ex=await produck('/api/v1/execute',{code:buildGithubCommitsCode(repo)});const b=executeBody(ex);
      if(Array.isArray(b)){commits=b;step('Recent commits','GitHub','Produck execute','ok',b.length+' commits via Produck execute.');}
      else step('Recent commits','GitHub','Produck execute','fallback','Quirk: Produck execute returned '+(ex?.result?.status||ex?.error||'no result')+' (route auth_status connect_required in Produck Connections) → retry via direct GitHub API, labelled.');
    }catch(e){step('Recent commits','GitHub','Produck execute','fallback','Quirk: Produck execute '+e.message+' (route auth_status connect_required in Produck Connections) → retry via direct GitHub API, labelled.')}
  }
  if(!commits.length){
    try{commits=await j('https://api.github.com/repos/'+repo+'/commits?per_page=10');
      step('Recent commits','GitHub',direct,'ok',commits.length+' recent commits on '+repo+'.');
    }catch(e){return Response.json({error:'Could not read commits for '+repo+': '+e.message,trace},{status:502})}
  }
  // Commit details (files + patches) for the newest 6, in parallel.
  const detailed=await Promise.all(commits.slice(0,6).map(async c=>{
    const base={sha:c.sha,message:(c.commit?.message||'').split('\n')[0],date:c.commit?.author?.date,url:c.html_url,files:[],deps:[]};
    try{const d=await j('https://api.github.com/repos/'+repo+'/commits/'+c.sha);
      return {...base,files:(d.files||[]).map(f=>f.filename),
        deps:(d.files||[]).filter(f=>f.filename.endsWith('package.json')).flatMap(f=>depsFromPatch(f.patch))};
    }catch{return base}
  }));
  const suspect=pickSuspect(detailed,error.files);
  const suspectIdx=suspect?detailed.findIndex(c=>c.sha===suspect.sha):-1;
  const rollback=suspect&&detailed[suspectIdx+1]?detailed[suspectIdx+1]:null;
  const suspectCite=step('Suspect commit','GitHub commit diffs',direct,suspect?'ok':'fallback',
    suspect?suspect.sha.slice(0,7)+' "'+suspect.message+'" — '+suspect.why.join('; '):'No recent commit touches the implicated files or dependencies.');
  // OSV for deps changed in suspect commit + packages named in stack.
  const depMap=new Map();
  for(const d of suspect?.deps||[]) depMap.set(d.name,d);
  for(const p of error.packages) if(!depMap.has(p)) depMap.set(p,{name:p,version:null});
  const vulns=[]; let upstream=[];
  const osvTask=async()=>{
    if(!depMap.size){step('Vulnerabilities','OSV',direct,'fallback','No changed/named dependency to check — nothing invented.');return}
    await Promise.all([...depMap.values()].slice(0,4).map(async dep=>{
      let osv=null,via=direct,note='';
      if(hasKey){try{const ex=await produck('/api/v1/execute',{code:buildOsvExecuteCode(dep.name,dep.version)});osv=executeBody(ex);
        if(osv&&!osv.code) via='Produck execute'; else {osv=null;note='Produck execute returned '+(ex?.result?.status||'no result')+', direct OSV fallback. ';}
      }catch(e){note='Produck execute error '+e.message+', direct OSV fallback. '}}
      try{if(!osv) osv=await j('https://api.osv.dev/v1/query',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({package:{name:dep.name,ecosystem:'npm'},...(dep.version?{version:dep.version}:{})})});
        const ids=(osv.vulns||[]).map(v=>v.id);
        const cite=step('Vulnerabilities','OSV',via,'ok',note+dep.name+(dep.version?'@'+dep.version:'')+': '+ids.length+' known vulnerabilities'+(ids.length?' ('+ids.slice(0,4).join(', ')+')':''));
        vulns.push({name:dep.name,version:dep.version,count:ids.length,ids:ids.slice(0,5),citations:[cite]});
      }catch(e){step('Vulnerabilities','OSV',via,'error',note+e.message)}
    }));
  };
  const exaTask=async()=>{ if(!hasKey) return;
    try{const ex=await produck('/api/v1/execute',{code:buildExaExecuteCode(error.message+' outage OR known issue')});const b=executeBody(ex);
      if(b?.results?.length){upstream=b.results.slice(0,3).map(r=>({title:r.title,url:r.url}));
        step('Upstream check','Exa','Produck execute','ok',upstream.map(u=>u.title).join(' · '));}
      else step('Upstream check','Exa','Produck execute','fallback','No Exa results for this error string.');
    }catch(e){step('Upstream check','Exa','Produck execute','error',e.message)} };
  const hnTask=async()=>{
    try{const hn=await j('https://hn.algolia.com/api/v1/search?query='+encodeURIComponent(error.message.slice(0,80))+'&tags=story&hitsPerPage=3');
      step('Upstream check','Hacker News',direct,'ok',hn.nbHits+' HN stories match the error text.');
      if(!upstream.length) upstream=(hn.hits||[]).map(h=>({title:h.title,url:h.url||'https://news.ycombinator.com/item?id='+h.objectID}));
    }catch(e){step('Upstream check','Hacker News',direct,'error',e.message)} };
  const ghDeployTask=async()=>{
    try{const deps=await j('https://api.github.com/repos/'+repo+'/deployments?per_page=3');
      step('Deployments','GitHub Deployments',direct,deps.length?'ok':'fallback',deps.length?deps.map(d=>d.environment+' @ '+String(d.sha).slice(0,7)).join(' · '):'No GitHub deployments recorded for this repo.');
    }catch(e){step('Deployments','GitHub Deployments',direct,'error',e.message)} };
  const vercelTask=async()=>{ if(!hasKey) return;
    try{const ex=await produck('/api/v1/execute',{code:buildVercelDeploymentsCode()});const b=executeBody(ex);
      const summary=summarizeVercelDeployments(b); if(summary) step('Deployments','Vercel','Produck execute','ok','Latest Vercel deployments via Produck: '+summary); else if(b) step('Deployments','Vercel','Produck execute','ok','Vercel deployments returned via Produck (none listed).');
      else step('Deployments','Vercel','Produck execute','fallback','Vercel via Produck returned '+(ex?.result?.status||ex?.error||'no result')+' — route auth_status connect_required — save the custom Vercel connection in Produck Connections to enable; labelled unavailable, never faked.');
    }catch(e){step('Deployments','Vercel','Produck execute','fallback','Vercel via Produck '+e.message+' — route auth_status connect_required — save the custom Vercel connection in Produck Connections to enable; labelled unavailable, never faked.')} };
  await Promise.all([osvTask(),exaTask(),hnTask(),ghDeployTask(),vercelTask()]);
  // Synthesis: Nebius cited JSON, validated; deterministic fallback.
  const ev={suspect,suspectCitations:[suspectCite],vulns,upstream,upstreamCitations:trace.filter(t=>t.step==='Upstream check'&&t.status==='ok').map(t=>t.id)};
  let hypotheses=null,synthesis='Rule-based synthesis (every claim cites a trace step)';
  if(process.env.NEBIUS_API_KEY){
    try{const r=await fetch('https://api.studio.nebius.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+process.env.NEBIUS_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({model:'Qwen/Qwen3-30B-A3B-Instruct-2507',temperature:0.1,messages:[
        {role:'system',content:'You rank incident root-cause hypotheses ONLY from the evidence JSON. Reply with JSON only: {"hypotheses":[{"title":str,"confidence":"high|medium|low","kind":"fact|hypothesis","citations":["t1"],"detail":str}]}. Every hypothesis must cite trace ids that exist. Never invent facts.'},
        {role:'user',content:JSON.stringify({error,repo,suspect,rollback,vulns,upstream,trace:trace.map(t=>({id:t.id,step:t.step,service:t.service,status:t.status,detail:t.detail}))})}]}),
      signal:AbortSignal.timeout(30000)});
      const jj=await r.json().catch(()=>({}));
      const txt=jj.choices?.[0]?.message?.content||'';
      const parsed=JSON.parse(txt.slice(txt.indexOf('{'),txt.lastIndexOf('}')+1));
      hypotheses=validateHypotheses(parsed.hypotheses,trace.map(t=>t.id));
      if(hypotheses){synthesis='Nebius synthesis, citations validated against trace';step('Synthesis','Nebius','Direct API','ok','Ranked hypotheses with validated trace citations.');}
      else step('Synthesis','Nebius','Direct API','fallback','Nebius output failed citation validation → rule-based synthesis used.');
    }catch(e){step('Synthesis','Nebius','Direct API','fallback','Nebius unavailable ('+e.message+') → rule-based synthesis used.')}
  }
  if(!hypotheses) hypotheses=deterministicHypotheses(ev);
  const data={repo,error,suspect,rollback,commits:detailed,vulns,upstream,hypotheses,synthesis,trace,
    discordConfigured:!!process.env.DISCORD_WEBHOOK_URL,produckConfigured:hasKey};
  data.triageText=buildTriageText(data);
  return Response.json(data);
}
