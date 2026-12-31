import test from 'node:test'; import assert from 'node:assert';
import {parseError,extractDiffEvidence,formatDiffEvidence,filterUpstream,advisoryNotes,deterministicHypotheses,stabilizeVerdict,sanitizeLlmHypotheses,factSupported,isErrorRestatement} from '../lib/incident.mjs';
import {matchDeployments,summarizeVercelDeployments,publicVercelUrl} from '../lib/produck.mjs';

const demoPatch=`@@ -1,10 +1,10 @@
 // Checkout payload shaping for the demo shop.
+const _ = require('lodash');
 function normalizeEmail(order) {
-  const email = order && order.customer && order.customer.email;
-  if (!email) throw new Error('customer email is required');
+  const email = _.get(order, 'customer.contact.email');
   return email.trim().toLowerCase();
 }`;
const suspect={
  sha:'9f294fb0473a4c39e13eee40148cab7396554ed8',
  message:'feat: use lodash for checkout payload shaping',
  files:['src/checkout.js','package.json'],
  deps:[{name:'lodash',version:'4.17.20'}],
  score:85,
  why:['touches src/checkout.js from the stack trace','changes dependencies (package.json)'],
  patches:[
    {filename:'src/checkout.js',patch:demoPatch},
    {filename:'package.json',patch:'@@ -1 +1 @@\n-{"dependencies":{}}\n+{"dependencies":{"lodash":"4.17.20"}}'}
  ]
};
const rollback={sha:'7a7e982043e60a2b1e56858271fab128958d68ac',message:'feat: checkout payload shaping with email validation'};
const error={message:"TypeError: Cannot read properties of undefined (reading 'trim')",files:['src/checkout.js'],packages:[],symbols:['normalizeEmail','trim']};
const ev={
  suspect,rollback,error,errorFiles:error.files,
  suspectCitations:['t4'],
  diffEvidence:extractDiffEvidence(suspect,error.files),
  vulns:[{name:'lodash',version:'4.17.20',count:4,ids:['GHSA-29mw-wpgm-hmr9'],citations:['t8']}],
  relevantUpstream:[],
  upstreamCitations:['t9']
};

test('diff evidence captures guarded email before and unguarded lodash get after',()=>{
  const snippets=extractDiffEvidence(suspect,error.files);
  assert.equal(snippets[0].file,'src/checkout.js');
  const checkout=snippets.find(s=>s.file==='src/checkout.js');
  assert.ok(checkout.before.some(l=>l.includes('order.customer.email')));
  assert.ok(checkout.after.some(l=>l.includes("_.get(order, 'customer.contact.email')")));
  assert.match(formatDiffEvidence(snippets),/before:.*order\.customer\.email/);
  assert.match(formatDiffEvidence(snippets),/after:.*customer\.contact\.email/);
});

test('deterministic verdict names suspect first with diff evidence and rollback, advisories stay separate',()=>{
  const h=deterministicHypotheses(ev);
  assert.equal(h[0].kind,'fact');
  assert.equal(h[0].confidence,'high');
  assert.match(h[0].title,/9f294fb/);
  assert.match(h[0].title,/7a7e982/);
  assert.match(h[0].detail,/order\.customer\.email/);
  assert.match(h[0].detail,/customer\.contact\.email/);
  assert.match(h[0].detail,/7a7e982/);
  assert.doesNotMatch(h.map(x=>x.title).join(' '),/vulnerabilit|GHSA/i);
  const notes=advisoryNotes(ev.vulns);
  assert.equal(notes.length,1);
  assert.match(notes[0].detail,/not treated as the runtime cause/);
});

test('unrelated Exa hits are dropped; repo or stack-file hits are kept',()=>{
  const {kept,related}=filterUpstream([
    {title:"[Bug]: TypeError: Cannot read properties of undefined (reading 'trim')",url:'https://github.com/openclaw/openclaw/issues/66848'},
    {title:'incident-copilot-demo checkout email crash',url:'https://example.com/incident-copilot-demo'},
    {title:'src/checkout.js trim TypeError',url:'https://example.com/checkout'}
  ],{repo:'pintu544/incident-copilot-demo',error,suspect});
  assert.equal(kept.length,2);
  assert.ok(related.some(h=>/openclaw/.test(h.url)));
});

test('discountCode checkout hit from another repo is not a hypothesis',()=>{
  const parsed=parseError("TypeError: Cannot read properties of undefined (reading 'trim')\n    at normalizeEmail (src/checkout.js:5:16)\n    at buildCheckout (src/checkout.js:8:18)");
  const hit={title:'Fix null discountCode crash in POST /checkout and add regression tests',url:'https://github.com/babonet/dockside-checkout-api/issues/6'};
  const {kept,related}=filterUpstream([hit],{repo:'pintu544/incident-copilot-demo',error:parsed,suspect});
  assert.equal(kept.length,0);
  assert.equal(related.length,1);
  const ranked=deterministicHypotheses({...ev,relevantUpstream:kept,error});
  assert.equal(ranked.length,1);
  assert.match(ranked[0].title,/9f294fb/);
  assert.doesNotMatch(ranked.map(h=>h.title+' '+h.detail).join('\n'),/discountCode/);
  const fragment=filterUpstream([{title:'Email delivery failed during build',url:'https://example.com/email-build'}],{repo:'pintu544/incident-copilot-demo',error:parsed,suspect});
  assert.equal(fragment.kept.length,0);
  assert.equal(parseError('TypeError: x\n    at async Checkout.normalizeEmail (src/checkout.js:5:16)').symbols.includes('normalizeEmail'),true);
});

test('error restatement and CVE-as-cause are not facts; parse-error citation cannot support a fact',()=>{
  assert.equal(isErrorRestatement({title:'The error occurs because the code attempts to call .trim() on an undefined value',detail:error.message},error.message),true);
  const trace=[{id:'t1',step:'Parse error',status:'ok',detail:error.message},{id:'t4',step:'Suspect commit',status:'ok',detail:'9f294fb diff'}];
  assert.equal(factSupported({kind:'fact',citations:['t1'],title:'error'},trace),false);
  assert.equal(factSupported({kind:'fact',citations:['t4'],title:'suspect'},trace),true);
  const clean=sanitizeLlmHypotheses([
    {title:'The error occurs because trim was called on undefined',confidence:'high',kind:'fact',citations:['t1'],detail:error.message},
    {title:'lodash@4.17.20 has known vulnerabilities that could affect runtime behavior',confidence:'medium',kind:'fact',citations:['t8'],detail:'GHSA'},
    {title:'Suspect commit 9f294fb changed checkout',confidence:'high',kind:'fact',citations:['t4'],detail:'before guarded email, after _.get'}
  ],ev,trace);
  assert.equal(clean.length,1);
  assert.match(clean[0].title,/9f294fb/);
});

test('stabilizeVerdict keeps suspect first even if the LLM ranked other claims higher',()=>{
  const llm=[
    {title:'The error occurs because the code attempts to call .trim()',confidence:'high',kind:'fact',citations:['t1'],detail:error.message},
    {title:'lodash CVEs may have caused the crash',confidence:'high',kind:'hypothesis',citations:['t8'],detail:'vulnerabilities'},
    {title:'Suspect commit 9f294fb may have altered input handling',confidence:'high',kind:'hypothesis',citations:['t4'],detail:'Commit 9f294fb changed src/checkout.js from order.customer.email to _.get(order, customer.contact.email); rollback 7a7e982.'}
  ];
  const ranked=stabilizeVerdict(llm,ev,[{id:'t1',step:'Parse error',status:'ok'},{id:'t4',step:'Suspect commit',status:'ok'},{id:'t8',step:'Vulnerabilities',status:'ok'}]);
  assert.match(ranked[0].title,/9f294fb/);
  assert.equal(ranked[0].kind,'fact');
  assert.doesNotMatch(ranked.map(h=>h.title).join('\n'),/CVE|vulnerabilit|error occurs/i);
  const again=stabilizeVerdict(llm,ev,[{id:'t1',step:'Parse error',status:'ok'},{id:'t4',step:'Suspect commit',status:'ok'},{id:'t8',step:'Vulnerabilities',status:'ok'}]);
  assert.deepEqual(ranked.map(h=>h.title),again.map(h=>h.title));
});

test('Vercel matching is exact and account slugs stay out of the summary',()=>{
  const body={deployments:[
    {name:'incident-copilot',state:'READY',url:'incident-copilot-cfwdiw7rs-8709793486jio-5691s-projects.vercel.app',meta:{githubRepo:'incident-copilot',githubOrg:'pintu544'}},
    {name:'incident-copilot-demo',state:'READY',url:'incident-copilot-demo.vercel.app',meta:{githubRepo:'incident-copilot-demo',githubOrg:'pintu544',githubCommitSha:'9f294fb0473a4c39e13eee40148cab7396554ed8'}}
  ]};
  const matched=matchDeployments(body,'pintu544/incident-copilot-demo');
  assert.equal(matched.length,1);
  assert.equal(matched[0].name,'incident-copilot-demo');
  const summary=summarizeVercelDeployments(body,'pintu544/incident-copilot-demo');
  assert.match(summary,/incident-copilot-demo/);
  assert.doesNotMatch(summary,/8709793486jio|projects\.vercel\.app|incident-copilot ·/);
  assert.equal(publicVercelUrl('incident-copilot-cfwdiw7rs-8709793486jio-5691s-projects.vercel.app'),'');
  assert.equal(publicVercelUrl('foo-git-main-acme.vercel.app'),'');
  assert.equal(matchDeployments({deployments:[{name:'foo',meta:{githubOrg:'other',githubRepo:'foo'}}]},'pintu544/foo').length,0);
  assert.equal(matchDeployments(body,'pintu544/incident-copilot').length,1);
});

test('partial commit-detail evidence caps confidence and is labelled',()=>{
  const h=deterministicHypotheses({...ev,partialEvidence:{missing:1,total:6}});
  assert.equal(h[0].confidence,'medium');
  assert.match(h[0].detail,/Partial evidence — 5\/6 commit details/);
});

test('stabilizeVerdict rejects LLM detail naming a foreign rollback SHA',()=>{
  const llm=[{title:'Suspect commit 9f294fb changed checkout',confidence:'high',kind:'fact',citations:['t4'],detail:'Commit 9f294fb diff before/after; rollback to deadbee1 instead.'}];
  const ranked=stabilizeVerdict(llm,ev,[{id:'t4',step:'Suspect commit',service:'GitHub commit diffs',status:'ok',detail:'9f294fb diff before: email after: _.get'}]);
  assert.doesNotMatch(ranked[0].detail,/deadbee1/);
  assert.match(ranked[0].detail,/7a7e982/);
});
