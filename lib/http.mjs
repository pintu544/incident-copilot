export function sleep(ms){return new Promise(r=>setTimeout(r,ms))}
export function isRetryableStatus(status){return status===429||status>=500}
export function isRetryableError(err){
  if(!err) return false;
  if(isRetryableStatus(err.status)) return true;
  const name=err.name||'';
  const msg=String(err.message||'');
  return name==='TimeoutError'||name==='AbortError'||/timeout|timed out|fetch failed|network|ECONNRESET|ETIMEDOUT|invalid json|504|502|503/i.test(msg);
}
function remainingMs(deadline,fallback){
  if(!deadline) return fallback;
  return Math.max(250,Math.min(fallback,deadline-Date.now()));
}
export async function fetchJsonWithRetry(url,opts={},cfg={}){
  const retries=cfg.retries??2;
  const backoffMs=cfg.backoffMs??400;
  const timeoutMs=cfg.timeoutMs??15000;
  const prefix=cfg.errorPrefix||(()=>{try{return new URL(url).hostname}catch{return 'request'}})();
  let lastErr;
  for(let attempt=0;attempt<=retries;attempt++){
    if(cfg.deadline && Date.now()>=cfg.deadline){
      const err=new Error(prefix+' deadline exceeded');
      err.status=504; throw err;
    }
    try{
      const r=await fetch(url,{...opts,headers:{...(cfg.headers||{}),...(opts.headers||{})},signal:opts.signal||AbortSignal.timeout(remainingMs(cfg.deadline,timeoutMs))});
      let data={};
      try{ data=await r.json(); }
      catch(parseErr){
        if(r.ok){
          const err=new Error(prefix+' invalid JSON');
          err.status=502; err.cause=parseErr;
          throw err;
        }
        data={};
      }
      if(!r.ok){
        const err=new Error(prefix+' '+r.status+(data?.error?' '+data.error:data?.message?' '+data.message:''));
        err.status=r.status; err.data=data;
        if(isRetryableStatus(r.status)&&attempt<retries&&(!cfg.deadline||Date.now()+backoffMs<cfg.deadline)){
          const wait=backoffMs*2**attempt;
          cfg.onRetry?.({attempt:attempt+1,retries,status:r.status,wait,error:err.message});
          await sleep(wait); lastErr=err; continue;
        }
        throw err;
      }
      return {data,status:r.status,attempts:attempt+1};
    }catch(e){
      if(e.status&&!isRetryableStatus(e.status)&&e.message!==prefix+' invalid JSON') throw e;
      lastErr=e;
      if(isRetryableError(e)&&attempt<retries&&(!cfg.deadline||Date.now()+backoffMs<cfg.deadline)){
        const wait=backoffMs*2**attempt;
        cfg.onRetry?.({attempt:attempt+1,retries,status:e.status,wait,error:e.message});
        await sleep(wait); continue;
      }
      throw e;
    }
  }
  throw lastErr;
}
export function githubReadError(repo,err,resource='repository data'){
  const status=err?.status||Number(String(err?.message||'').match(/\b(404|403|401|429)\b/)?.[1]);
  if(status===404) return {status:404,error:'Could not read '+repo+'. The repository is missing, private, or renamed. Check the owner/repo and that it is public.'};
  if(status===403||status===429) return {status,error:'Could not read '+repo+'. GitHub refused the request (rate limit or access denied). Try again in a few minutes.'};
  if(status===401) return {status:401,error:'Could not read '+repo+'. GitHub authentication failed for this repository.'};
  return {status:502,error:'Could not read '+resource+' for '+repo+'. GitHub did not return a usable response. Try again shortly.'};
}
