export function buildExaExecuteCode(query){
  const q=String(query||'').slice(0,200); if(!q) return null;
  return `async () => { const s = await produck.search('search', {provider:'exa'}); const r = (s.candidates||[]).find(c => c.method==='POST' && c.path==='/search'); if(!r) throw new Error('route not found'); return await produck.call({route_id:r.routeId, body:{query:${JSON.stringify(q)},numResults:3}}); }`;
}
export function buildOsvExecuteCode(name,version){
  if(!/^[\w@./-]+$/.test(name||'')) return null;
  if(version!=null && !/^[\w.+-]+$/.test(version)) return null;
  const body=version?{package:{name,ecosystem:'npm'},version}:{package:{name,ecosystem:'npm'}};
  return `async () => { const s = await produck.search('query', {provider:'osv'}); const r = (s.candidates||[]).find(c => c.method==='POST' && c.path==='/v1/query'); if(!r) throw new Error('route not found'); return await produck.call({route_id:r.routeId, body:${JSON.stringify(body)}}); }`;
}
export function buildGithubCommitsCode(repo){
  if(!/^[\w.-]+\/[\w.-]+$/.test(repo||'')) return null;
  const [owner,name]=repo.split('/');
  return `async () => { const s = await produck.search('list commits', {provider:'github'}); const r = (s.candidates||[]).find(c => c.method==='GET' && c.path==='/repos/{owner}/{repo}/commits'); if(!r) throw new Error('route not found'); return await produck.call({route_id:r.routeId, path_params:{owner:${JSON.stringify(owner)}, repo:${JSON.stringify(name)}}, query:{per_page:10}}); }`;
}
export function buildVercelDeploymentsCode(){
  return `async () => { const s = await produck.search('list deployments', {provider:'vercel'}); const r = (s.candidates||[]).find(c => c.method==='GET' && c.path==='/v7/deployments'); if(!r) throw new Error('route not found'); return await produck.call({route_id:r.routeId, query:{limit:5}}); }`;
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
export function summarizeVercelDeployments(body){
  const deps=body?.deployments;
  if(!Array.isArray(deps)||!deps.length) return null;
  return deps.slice(0,5).map(d=>[d.name||'deployment',d.state||d.readyState||'',d.url?'https://'+d.url:''].filter(Boolean).join(' · ')).join(' | ');
}
