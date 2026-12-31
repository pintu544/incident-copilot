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
export function extractCommits(body){
  if(Array.isArray(body)) return body;
  if(Array.isArray(body?.commits)) return body.commits;
  return null;
}
// Only deployments that plausibly belong to the submitted repo are evidence.
// Unrelated account deployments are never shown.
export function matchDeployments(body,repo){
  const deps=body?.deployments; if(!Array.isArray(deps)) return null;
  const repoName=String(repo||'').split('/')[1]||'';
  return deps.filter(d=>{
    const metaRepo=d.meta?.githubRepo||d.meta?.githubCommitRepo||'';
    if(metaRepo) return metaRepo===repoName;
    const n=d.name||'';
    return n===repoName||repoName.startsWith(n+'-')||n.startsWith(repoName+'-');
  });
}
export function summarizeVercelDeployments(body,repo){
  const deps=repo?matchDeployments(body,repo):body?.deployments;
  if(!Array.isArray(deps)||!deps.length) return null;
  return deps.slice(0,5).map(d=>[d.name||'deployment',d.state||d.readyState||'',d.meta?.githubCommitSha?String(d.meta.githubCommitSha).slice(0,7):'',d.url?'https://'+d.url:''].filter(Boolean).join(' \u00b7 ')).join(' | ');
}
