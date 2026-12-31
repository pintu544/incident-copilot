import test from 'node:test'; import assert from 'node:assert';

function jsonRes(status,body){
  return {ok:status>=200&&status<300,status,json:async()=>body};
}

test('GET reports Produck auth status without leaking a key',async()=>{
  const prev=process.env.PRODUCK_API_KEY;
  delete process.env.PRODUCK_API_KEY;
  const {GET}=await import('../app/api/analyze/route.js');
  const res=await GET();
  const body=await res.json();
  assert.equal(body.ok,true);
  assert.equal(body.produckConfigured,false);
  assert.equal(body.produckAuth,'missing');
  assert.equal(JSON.stringify(body).includes('Bearer'),false);
  if(prev) process.env.PRODUCK_API_KEY=prev;
});

test('GET with a configured key reports configured and never echoes the key',async()=>{
  const prev=process.env.PRODUCK_API_KEY;
  process.env.PRODUCK_API_KEY='sentinel-produck-key-do-not-leak';
  const {GET}=await import('../app/api/analyze/route.js');
  const res=await GET();
  const body=await res.json();
  assert.equal(body.produckConfigured,true);
  assert.equal(body.produckAuth,'configured');
  assert.equal(JSON.stringify(body).includes('sentinel-produck-key-do-not-leak'),false);
  if(prev) process.env.PRODUCK_API_KEY=prev; else delete process.env.PRODUCK_API_KEY;
});

test('missing repo returns a friendly 404 instead of raw api.github.com 404',async()=>{
  const prevP=process.env.PRODUCK_API_KEY; const prevN=process.env.NEBIUS_API_KEY;
  delete process.env.PRODUCK_API_KEY; delete process.env.NEBIUS_API_KEY;
  const orig=globalThis.fetch;
  globalThis.fetch=async(url)=>{
    if(String(url).includes('api.github.com')) return jsonRes(404,{message:'Not Found'});
    return jsonRes(500,{});
  };
  try{
    const {POST}=await import('../app/api/analyze/route.js');
    const req=new Request('http://local/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({repo:'pintu544/this-repo-does-not-exist-xyz',error:"TypeError: x\n at f (src/checkout.js:5:16)"})});
    const res=await POST(req);
    const body=await res.json();
    assert.equal(res.status,404);
    assert.match(body.error,/missing, private, or renamed/);
    assert.doesNotMatch(body.error,/api\.github\.com 404/);
    assert.equal(body.produckAuth,'missing');
  } finally {
    globalThis.fetch=orig;
    if(prevP) process.env.PRODUCK_API_KEY=prevP;
    if(prevN) process.env.NEBIUS_API_KEY=prevN;
  }
});

test('demo-shaped analysis ranks the suspect commit first with rollback parent',async()=>{
  const prevP=process.env.PRODUCK_API_KEY; const prevN=process.env.NEBIUS_API_KEY;
  delete process.env.PRODUCK_API_KEY; delete process.env.NEBIUS_API_KEY;
  const orig=globalThis.fetch;
  const commits=[
    {sha:'0d28de305d69c8fa44f78a2ceb8fba95aa274324',html_url:'https://github.com/pintu544/incident-copilot-demo/commit/0d28de3',commit:{message:'docs: note demo incident',author:{date:'2026-12-30T15:40:22Z'}},parents:[{sha:'9f294fb0473a4c39e13eee40148cab7396554ed8'}]},
    {sha:'9f294fb0473a4c39e13eee40148cab7396554ed8',html_url:'https://github.com/pintu544/incident-copilot-demo/commit/9f294fb',commit:{message:'feat: use lodash for checkout payload shaping',author:{date:'2026-12-30T15:40:22Z'}},parents:[{sha:'7a7e982043e60a2b1e56858271fab128958d68ac'}]},
    {sha:'7a7e982043e60a2b1e56858271fab128958d68ac',html_url:'https://github.com/pintu544/incident-copilot-demo/commit/7a7e982',commit:{message:'feat: checkout payload shaping with email validation',author:{date:'2026-12-30T15:40:20Z'}},parents:[]}
  ];
  const details={
    '0d28de305d69c8fa44f78a2ceb8fba95aa274324':{parents:[{sha:'9f294fb0473a4c39e13eee40148cab7396554ed8'}],files:[{filename:'README.md',patch:'@@ -1 +1 @@\n-a\n+b'}]},
    '9f294fb0473a4c39e13eee40148cab7396554ed8':{parents:[{sha:'7a7e982043e60a2b1e56858271fab128958d68ac'}],files:[
      {filename:'package.json',patch:'@@ -1 +1 @@\n-{"dependencies":{}}\n+{"dependencies":{"lodash":"4.17.20"}}'},
      {filename:'src/checkout.js',patch:"@@ -1,6 +1,6 @@\n-  const email = order && order.customer && order.customer.email;\n-  if (!email) throw new Error('customer email is required');\n+  const email = _.get(order, 'customer.contact.email');\n"}
    ]},
    '7a7e982043e60a2b1e56858271fab128958d68ac':{parents:[],files:[{filename:'src/checkout.js',patch:'@@ -1 +1 @@\n+guarded'}]}
  };
  globalThis.fetch=async(url,opts={})=>{
    const u=String(url);
    if(u.includes('/commits?per_page=10')) return jsonRes(200,commits);
    const m=u.match(/\/commits\/([0-9a-f]{40})/i);
    if(m) return jsonRes(200,details[m[1]]||{files:[]});
    if(u.includes('api.osv.dev')) return jsonRes(200,{vulns:[{id:'GHSA-29mw-wpgm-hmr9'}]});
    if(u.includes('hn.algolia.com')) return jsonRes(200,{nbHits:0,hits:[]});
    if(u.includes('/deployments')) return jsonRes(200,[]);
    return jsonRes(404,{});
  };
  try{
    const {POST}=await import('../app/api/analyze/route.js');
    const req=new Request('http://local/api/analyze',{method:'POST',headers:{'Content-Type':'application/json','x-forwarded-for':'test-demo'},body:JSON.stringify({repo:'pintu544/incident-copilot-demo',error:"TypeError: Cannot read properties of undefined (reading 'trim')\n    at normalizeEmail (src/checkout.js:5:16)"})});
    const res=await POST(req);
    const body=await res.json();
    assert.equal(res.status,200);
    assert.equal(body.suspect.sha.slice(0,7),'9f294fb');
    assert.equal(body.rollback.sha.slice(0,7),'7a7e982');
    assert.match(body.hypotheses[0].title,/9f294fb/);
    assert.match(body.hypotheses[0].detail,/order\.customer\.email/);
    assert.match(body.hypotheses[0].detail,/customer\.contact\.email/);
    assert.equal(body.hypotheses[0].kind,'fact');
    assert.ok(body.advisories.length>=1);
    assert.doesNotMatch(body.hypotheses.map(h=>h.title).join('\n'),/vulnerabilit/i);
    assert.equal(body.produckAuth,'missing');
    assert.match(body.serviceSummary,/fallbacks:/);
  } finally {
    globalThis.fetch=orig;
    if(prevP) process.env.PRODUCK_API_KEY=prevP;
    if(prevN) process.env.NEBIUS_API_KEY=prevN;
  }
});

test('mocked Produck discovery ranks candidates and records a 4xx fix-and-retry',async()=>{
  const prevP=process.env.PRODUCK_API_KEY; const prevN=process.env.NEBIUS_API_KEY;
  process.env.PRODUCK_API_KEY='test-key-not-real'; delete process.env.NEBIUS_API_KEY;
  const orig=globalThis.fetch;
  globalThis.fetch=async(url,opts={})=>{
    const u=String(url);
    if(u.includes('/api/v1/search')){
      const body=JSON.parse(opts.body||'{}');
      if(!body.provider) return jsonRes(200,{candidates:[{provider:body.query.includes('osv')?'osv':'github',score:9,auth_status:'ready'}]});
      if(body.provider==='github' && /diff|ref/.test(body.query)) return jsonRes(200,{candidates:[
        {routeId:'github:get:/repos/{owner}/{repo}/commits/{ref}',method:'GET',path:'/repos/{owner}/{repo}/commits/{ref}',auth_status:'ready',score:12},
        {routeId:'github:get:/repos/{owner}/{repo}',method:'GET',path:'/repos/{owner}/{repo}',auth_status:'ready',score:8}
      ]});
      if(body.provider==='github') return jsonRes(200,{candidates:[
        {routeId:'github:get:/repos/{owner}/{repo}/commits',method:'GET',path:'/repos/{owner}/{repo}/commits',auth_status:'connect_required',score:20},
        {routeId:'github:get:/repos/{owner}/{repo}/commits',method:'GET',path:'/repos/{owner}/{repo}/commits',auth_status:'ready',score:11},
        {routeId:'github:get:/search/commits',method:'GET',path:'/search/commits',auth_status:'public',score:7}
      ]});
      if(body.provider==='osv') return jsonRes(200,{candidates:[{routeId:'osv:post:/v1/query',method:'POST',path:'/v1/query',auth_status:'public',score:10}]});
      if(body.provider==='exa') return jsonRes(200,{candidates:[{routeId:'exa:post:/search',method:'POST',path:'/search',auth_status:'instant',score:10}]});
      if(body.provider==='vercel') return jsonRes(200,{candidates:[{routeId:'vercel:get:/v7/deployments',method:'GET',path:'/v7/deployments',auth_status:'ready',score:10}]});
      return jsonRes(200,{candidates:[]});
    }
    if(u.includes('/api/v1/routes/')) return jsonRes(200,{schema:{query:'params'},quirks:['use params instead of query'],auth_status:'ready'});
    if(u.includes('/api/v1/execute')){
      const code=JSON.parse(opts.body||'{}').code||'';
      if(code.includes('github:get:/repos/{owner}/{repo}/commits"') && code.includes('query:{per_page:10}'))
        return jsonRes(200,{result:{status:400,body:{error:'unknown parameter query'}}});
      if(code.includes('github:get:/repos/{owner}/{repo}/commits"') && code.includes('params:{per_page:10}'))
        return jsonRes(200,{result:{status:200,body:{commits:[
          {sha:'9f294fb0473a4c39e13eee40148cab7396554ed8',html_url:'https://github.com/x/commit/9f294fb',commit:{message:'feat: use lodash for checkout payload shaping',author:{date:'2026-12-30'}},parents:[{sha:'7a7e982043e60a2b1e56858271fab128958d68ac'}]},
          {sha:'7a7e982043e60a2b1e56858271fab128958d68ac',html_url:'https://github.com/x/commit/7a7e982',commit:{message:'good',author:{date:'2026-30'}},parents:[]}
        ]}}});
      if(code.includes('commits/{ref}') || code.includes('ref:'))
        return jsonRes(200,{result:{status:200,body:{parents:[{sha:'7a7e982043e60a2b1e56858271fab128958d68ac'}],files:[
          {filename:'src/checkout.js',patch:"@@\n-  const email = order && order.customer && order.customer.email;\n+  const email = _.get(order, 'customer.contact.email');\n"},
          {filename:'package.json',patch:'@@\n-{"dependencies":{}}\n+{"dependencies":{"lodash":"4.17.20"}}'}
        ]}}});
      if(code.includes('osv:')) return jsonRes(200,{result:{status:200,body:{vulns:[{id:'GHSA-29mw-wpgm-hmr9'}]}}});
      if(code.includes('exa:')) return jsonRes(200,{result:{status:200,body:{results:[]}}});
      if(code.includes('vercel:')) return jsonRes(200,{result:{status:200,body:{deployments:[{name:'incident-copilot',state:'READY',url:'incident-copilot-abc-team-projects.vercel.app'}]}}});
      return jsonRes(200,{result:{status:200,body:{}}});
    }
    if(u.includes('api.osv.dev')) return jsonRes(200,{vulns:[]});
    if(u.includes('hn.algolia.com')) return jsonRes(200,{nbHits:0,hits:[]});
    if(u.includes('/deployments')) return jsonRes(200,[]);
    if(u.includes('api.github.com')) return jsonRes(200,[]);
    return jsonRes(404,{});
  };
  try{
    const {POST}=await import('../app/api/analyze/route.js');
    const req=new Request('http://local/api/analyze',{method:'POST',headers:{'Content-Type':'application/json','x-forwarded-for':'test-produck'},body:JSON.stringify({repo:'pintu544/incident-copilot-demo',error:"TypeError: Cannot read properties of undefined (reading 'trim')\n    at normalizeEmail (src/checkout.js:5:16)"})});
    const res=await POST(req);
    const body=await res.json();
    assert.equal(res.status,200);
    assert.ok(body.discovery.length>=4);
    const commits=body.discovery.find(d=>d.task==='commits');
    assert.ok(commits.candidates.length>=2);
    assert.equal(commits.chosen.auth_status,'ready');
    assert.match(commits.reason,/auth_status ready/);
    assert.ok(body.trace.some(t=>/fixed and retried/.test(t.detail)));
    assert.match(body.serviceSummary,/GitHub via Produck/);
    assert.doesNotMatch(JSON.stringify(body.trace),/incident-copilot · READY/);
    assert.equal(body.suspect.sha.slice(0,7),'9f294fb');
  } finally {
    globalThis.fetch=orig;
    if(prevP) process.env.PRODUCK_API_KEY=prevP; else delete process.env.PRODUCK_API_KEY;
    if(prevN) process.env.NEBIUS_API_KEY=prevN;
  }
});
