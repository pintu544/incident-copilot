import test from 'node:test'; import assert from 'node:assert';
import {fetchJsonWithRetry,githubReadError,isRetryableStatus} from '../lib/http.mjs';

test('github 404 and private repos get a friendly error, not a raw host status',()=>{
  const missing=githubReadError('pintu544/no-such-repo',Object.assign(new Error('api.github.com 404'),{status:404}));
  assert.equal(missing.status,404);
  assert.match(missing.error,/missing, private, or renamed/);
  assert.doesNotMatch(missing.error,/api\.github\.com 404/);
  const limited=githubReadError('pintu544/incident-copilot-demo',Object.assign(new Error('api.github.com 403'),{status:403}));
  assert.match(limited.error,/rate limit or access denied/);
  const throttled=githubReadError('pintu544/incident-copilot-demo',Object.assign(new Error('api.github.com 429'),{status:429}));
  assert.equal(throttled.status,429);
});

test('fetchJsonWithRetry rejects a successful response with invalid JSON',async()=>{
  const orig=globalThis.fetch;
  globalThis.fetch=async()=>({ok:true,status:200,json:async()=>{throw new Error('bad json')}});
  try{
    await assert.rejects(()=>fetchJsonWithRetry('https://api.github.com/repos/x/y/commits',{},{retries:0,backoffMs:1}),/invalid JSON/);
  } finally { globalThis.fetch=orig; }
});

test('fetchJsonWithRetry keeps status when an error body is null',async()=>{
  const orig=globalThis.fetch;
  globalThis.fetch=async()=>({ok:false,status:404,json:async()=>null});
  try{
    await assert.rejects(
      ()=>fetchJsonWithRetry('https://api.github.com/repos/x/y/commits',{},{retries:0,backoffMs:1}),
      err=>err.status===404 && /404/.test(err.message)
    );
  } finally { globalThis.fetch=orig; }
});

test('retryable statuses include 5xx and 429',()=>{
  assert.equal(isRetryableStatus(504),true);
  assert.equal(isRetryableStatus(502),true);
  assert.equal(isRetryableStatus(429),true);
  assert.equal(isRetryableStatus(404),false);
});

test('fetchJsonWithRetry retries 504 then succeeds and records retries',async()=>{
  const retries=[];
  let n=0;
  const orig=globalThis.fetch;
  globalThis.fetch=async()=>{
    n++;
    if(n<3) return {ok:false,status:504,json:async()=>({error:'gateway timeout'})};
    return {ok:true,status:200,json:async()=>({ok:true,n})};
  };
  try{
    const {data,attempts}=await fetchJsonWithRetry('https://agentic.tryproduck.com/api/v1/execute',{method:'POST'},{retries:2,backoffMs:1,onRetry:info=>retries.push(info)});
    assert.equal(data.ok,true);
    assert.equal(attempts,3);
    assert.equal(retries.length,2);
    assert.equal(retries[0].status,504);
  } finally { globalThis.fetch=orig; }
});

test('fetchJsonWithRetry does not retry a 404',async()=>{
  let n=0;
  const orig=globalThis.fetch;
  globalThis.fetch=async()=>{n++;return {ok:false,status:404,json:async()=>({message:'Not Found'})};};
  try{
    await assert.rejects(()=>fetchJsonWithRetry('https://api.github.com/repos/x/y/commits',{},{retries:2,backoffMs:1}),/404/);
    assert.equal(n,1);
  } finally { globalThis.fetch=orig; }
});
