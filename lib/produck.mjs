// Execute snippets call the routeId that Produck search discovered in
// app/api/analyze/route.js — discovery drives execution, no re-search inside.
const call=(routeId,args)=>routeId?`async () => await produck.call({route_id:${JSON.stringify(routeId)}${args?','+args:''}});`:null;
export function buildExaExecuteCode(query,routeId){
  const q=String(query||'').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g,'[email]').replace(/\b(?:sk|ghp|github_pat|xox[baprs])[-_][\w-]{8,}\b/g,'[token]').slice(0,200); if(!q) return null;
  return call(routeId,`body:{query:${JSON.stringify(q)},numResults:3}`);
}
export function buildOsvExecuteCode(name,version,routeId){
  if(!/^[\w@./-]+$/.test(name||'')) return null;
  if(version!=null && !/^[\w.+-]+$/.test(version)) return null;
  const body=version?{package:{name,ecosystem:'npm'},version}:{package:{name,ecosystem:'npm'}};
  return call(routeId,`body:${JSON.stringify(body)}`);
}
export function buildGithubCommitsCode(repo,routeId){
  if(!/^[\w.-]+\/[\w.-]+$/.test(repo||'')) return null;
  const [owner,name]=repo.split('/');
  return call(routeId,`path_params:{owner:${JSON.stringify(owner)},repo:${JSON.stringify(name)}},query:{per_page:10}`);
}
export function buildGithubCommitDetailCode(repo,sha,routeId){
  if(!/^[\w.-]+\/[\w.-]+$/.test(repo||'')||!/^[0-9a-f]{7,40}$/i.test(sha||'')) return null;
  const [owner,name]=repo.split('/');
  return call(routeId,`path_params:{owner:${JSON.stringify(owner)},repo:${JSON.stringify(name)},ref:${JSON.stringify(sha)}}`);
}
export function buildVercelDeploymentsCode(routeId){
  return call(routeId,`query:{limit:20}`);
}
export function executeBody(data){
  const res=data?.result;
  if(!res||res.status!==200||res.body==null) return null;
  return res.body;
}
export function executeStatus(data){
  return data?.result?.status ?? data?.status ?? null;
}
export function extractCommits(body){
  if(Array.isArray(body)) return body;
  if(Array.isArray(body?.commits)) return body.commits;
  return null;
}
export function publicVercelUrl(url){
  if(!url) return '';
  const host=String(url).replace(/^https?:\/\//,'').replace(/\/$/,'');
  if(!host) return '';
  // Any *.vercel.app host can embed a deployment hash or account slug.
  // Show only a non-Vercel custom domain, never the generated vercel.app URL.
  if(/\.vercel\.app$/i.test(host)) return '';
  return 'https://'+host;
}
function deploymentRepoKeys(d){
  const meta=d?.meta||{};
  const keys=[];
  const org=meta.githubOrg||meta.githubCommitOrg||'';
  const repo=meta.githubRepo||meta.githubCommitRepo||'';
  if(org&&repo) keys.push(String(org)+'/'+String(repo));
  if(repo) keys.push(String(repo));
  if(meta.githubRepoFullName) keys.push(String(meta.githubRepoFullName));
  if(d?.name) keys.push(String(d.name));
  return keys.map(k=>k.toLowerCase());
}
// Exact repo or project-name match only. Shared prefixes (incident-copilot vs
// incident-copilot-demo) are different projects and must not match.
export function matchDeployments(body,repo){
  const deps=body?.deployments; if(!Array.isArray(deps)) return null;
  const full=String(repo||'').toLowerCase();
  const repoName=full.split('/')[1]||'';
  if(!repoName) return [];
  return deps.filter(d=>{
    const meta=d?.meta||{};
    const org=String(meta.githubOrg||meta.githubCommitOrg||'').toLowerCase();
    const repoMeta=String(meta.githubRepo||meta.githubCommitRepo||'').toLowerCase();
    const fullMeta=String(meta.githubRepoFullName|| (org&&repoMeta?org+'/'+repoMeta:'')).toLowerCase();
    if(fullMeta) return fullMeta===full;
    if(org) return false;
    const keys=deploymentRepoKeys(d);
    return keys.some(k=>k===full||k===repoName);
  });
}
export function summarizeVercelDeployments(body,repo){
  const deps=repo?matchDeployments(body,repo):body?.deployments;
  if(!Array.isArray(deps)||!deps.length) return null;
  return deps.slice(0,5).map(d=>{
    const url=publicVercelUrl(d.url);
    return [d.name||'deployment',d.state||d.readyState||'',d.meta?.githubCommitSha?String(d.meta.githubCommitSha).slice(0,7):'',url].filter(Boolean).join(' \u00b7 ');
  }).join(' | ');
}
