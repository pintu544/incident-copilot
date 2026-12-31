import test from 'node:test'; import assert from 'node:assert';
import {rankCandidates,chooseCandidate,formatDiscoveryDetail,rewriteExecuteCode,isClientErrorStatus,serviceSummary} from '../lib/discovery.mjs';

test('rankCandidates prefers ready auth and task path over connect_required',()=>{
  const ranked=rankCandidates([
    {routeId:'gh-connect',path:'/repos/{owner}/{repo}/commits',auth_status:'connect_required',score:99,method:'GET'},
    {routeId:'gh-ready',path:'/repos/{owner}/{repo}/commits',auth_status:'ready',score:10,method:'GET'},
    {routeId:'gh-other',path:'/repos/{owner}/{repo}',auth_status:'ready',score:50,method:'GET'},
    {routeId:'gh-search',path:'/search/commits',auth_status:'public',score:40,method:'GET'}
  ],{path:'/repos/{owner}/{repo}/commits',pathIncludes:['/commits']});
  const choice=chooseCandidate(ranked,{path:'/repos/{owner}/{repo}/commits'});
  assert.equal(choice.chosen.routeId,'gh-ready');
  assert.match(choice.reason,/auth_status ready/);
  assert.ok(choice.shown.some(c=>c.routeId==='gh-ready'));
  assert.ok(choice.shown.length>=1 && choice.shown.length<=5);
  assert.match(formatDiscoveryDetail('list commits','github',ranked,choice),/Search query "list commits"/);
});

test('4xx quirk rewrite fixes query/params or ref/sha',()=>{
  assert.equal(isClientErrorStatus(400),true);
  assert.equal(isClientErrorStatus(404),true);
  assert.equal(isClientErrorStatus(504),false);
  const code='async () => await produck.call({route_id:"r1",query:{per_page:10}});';
  const fixed=rewriteExecuteCode(code,'400 unknown parameter query; use params',{quirks:['query must be params']});
  assert.match(fixed,/params:\{per_page:10\}/);
  const detail='async () => await produck.call({route_id:"r2",path_params:{owner:"a",repo:"b",ref:"abc1234"}});';
  assert.match(rewriteExecuteCode(detail,'invalid ref; path param sha required',{}),/sha:"abc1234"/);
});

test('service summary reports Produck successes and fallback count',()=>{
  const s=serviceSummary([
    {service:'GitHub',step:'Recent commits',via:'Produck execute',status:'ok'},
    {service:'GitHub commit diffs',step:'Suspect commit',via:'Produck execute',status:'ok'},
    {service:'OSV',step:'Vulnerabilities',via:'Produck execute',status:'ok'},
    {service:'Exa',step:'Upstream check',via:'Produck execute',status:'ok'},
    {service:'Vercel',step:'Deployments',via:'Produck execute',status:'ok'}
  ],true);
  assert.match(s,/GitHub via Produck ✓/);
  assert.match(s,/OSV via Produck ✓/);
  assert.match(s,/Exa via Produck ✓/);
  assert.match(s,/Vercel via Produck ✓/);
  assert.match(s,/fallbacks: 0/);
  const mixed=serviceSummary([
    {service:'GitHub',step:'Recent commits',via:'Produck execute',status:'ok',detail:'3 commits'},
    {service:'OSV',step:'Vulnerabilities',via:'Direct public API (labelled fallback)',status:'fallback',detail:'fallback'},
    {service:'Exa',step:'Upstream check',via:'Produck execute',status:'fallback',detail:'No usable Exa route was discovered — Exa not run.'}
  ],true);
  assert.match(mixed,/OSV unavailable|OSV labelled fallback/);
  assert.match(mixed,/Exa unavailable/);
  assert.match(mixed,/Vercel not run/);
  assert.match(mixed,/fallbacks: 2/);
});

test('chooseCandidate rejects a ready wrong-path route',()=>{
  const ranked=rankCandidates([
    {routeId:'wrong',path:'/repos/{owner}/{repo}',auth_status:'ready',score:99,method:'GET'},
    {routeId:'right',path:'/repos/{owner}/{repo}/commits',auth_status:'ready',score:10,method:'GET'}
  ],{path:'/repos/{owner}/{repo}/commits',method:'GET'});
  const choice=chooseCandidate(ranked,{path:'/repos/{owner}/{repo}/commits',method:'GET'});
  assert.equal(choice.chosen.routeId,'right');
  assert.ok(choice.shown.some(c=>c.routeId==='right'));
});

test('chosen compatible route stays visible even when it ranks below five other candidates',()=>{
  const ranked=rankCandidates([
    {routeId:'a',path:'/other',auth_status:'ready',score:90,method:'GET'},
    {routeId:'b',path:'/other',auth_status:'ready',score:80,method:'GET'},
    {routeId:'c',path:'/other',auth_status:'ready',score:70,method:'GET'},
    {routeId:'d',path:'/other',auth_status:'ready',score:60,method:'GET'},
    {routeId:'e',path:'/other',auth_status:'ready',score:50,method:'GET'},
    {routeId:'right',path:'/repos/{owner}/{repo}/commits',auth_status:'ready',score:1,method:'GET'}
  ],{path:'/repos/{owner}/{repo}/commits',method:'GET'});
  const choice=chooseCandidate(ranked,{path:'/repos/{owner}/{repo}/commits',method:'GET'});
  assert.equal(choice.chosen.routeId,'right');
  assert.ok(choice.shown.some(c=>c.routeId==='right'));
});

test('rankCandidates ignores null search entries',()=>{
  const ranked=rankCandidates([null,{routeId:'ok',path:'/v1/query',auth_status:'public',method:'POST'}],{path:'/v1/query',method:'POST'});
  assert.equal(ranked.length,1);
  assert.equal(ranked[0].routeId,'ok');
});
