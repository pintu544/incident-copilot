export function sleep(ms){return new Promise(r=>setTimeout(r,ms))}
export function isRetryableStatus(status){return status===429||status>=500}
export function isRetryableError(err){
  if(!err) return false;
  if(isRetryableStatus(err.status)) return true;
  const name=err.name||'';
  const msg=String(err.message||'');
  return name==='TimeoutError'||name==='AbortError'||/timeout|timed out|fetch failed|network|ECONNRESET|ETIMEDOUT|504|502|503/i.test(msg);
}
export async function fetchJsonWithRetry(url,opts={},cfg={}){
  const retries=cfg.retries??2;
  const backoffMs=cfg.backoffMs??400;
  const timeoutMs=cfg.timeoutMs??15000;
  const prefix=cfg.errorPrefix||(()=>{try{return new URL(url).hostname}catch{return 'request'}})();
  let lastErr;
  for(let attempt=0;attempt<=retries;attempt++){
    try{
      const r=await fetch(url,{...opts,headers:{...(cfg.headers||{}),...(opts.headers||{})},signal:opts.signal||AbortSignal.timeout(timeoutMs)});
      const data=await r.json().catch(()=>({}));
      if(!r.ok){
        const err=new Error(prefix+' '+r.status+(data.error?' '+data.error:data.message?' '+data.message:''));
        err.status=r.status; err.data=data;
        if(isRetryableStatus(r.status)&&attempt<retries){
          const wait=backoffMs*2**attempt;
          cfg.onRetry?.({attempt:attempt+1,retries,status:r.status,wait,error:err.message});
          await sleep(wait); lastErr=err; continue;
        }
        throw err;
      }
      return {data,status:r.status,attempts:attempt+1};
    }catch(e){
      if(e.status&&!isRetryableStatus(e.status)) throw e;
      lastErr=e;
      if(isRetryableError(e)&&attempt<retries){
        const wait=backoffMs*2**attempt;
        cfg.onRetry?.({attempt:attempt+1,retries,status:e.status,wait,error:e.message});
        await sleep(wait); continue;
      }
      throw e;
    }
  }
  throw lastErr;
}
export function githubReadError(repo,err){
  const status=err?.status||Number(String(err?.message||'').match(/\b(404|403|401|429)\b/)?.[1]);
  if(status===404) return {status:404,error:'Could not read '+repo+'. The repository is missing, private, or renamed. Check the owner/repo and that it is public.'};
  if(status===403||status===429) return {status:403,error:'Could not read '+repo+'. GitHub refused the request (rate limit or access denied). Try again in a few minutes.'};
  if(status===401) return {status:401,error:'Could not read '+repo+'. GitHub authentication failed for this repository.'};
  return {status:502,error:'Could not read commits for '+repo+'. GitHub did not return a usable commit list. Try again shortly.'};
}
