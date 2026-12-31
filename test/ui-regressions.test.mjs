import test from 'node:test';import assert from 'node:assert';import {readFileSync} from 'node:fs';
const page=readFileSync(new URL('../app/page.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../app/globals.css',import.meta.url),'utf8');
test('cancel and timeout give honest feedback, never a stuck Triaging button',()=>{
 assert.match(page,/Triage canceled\./);assert.match(page,/Triage timed out\./);
 assert.match(page,/setTimeout\(\(\)=>\{timedOut=true;ctl\.abort\(\)\},120000\)/);
 assert.match(page,/finally\{clearTimeout\(timer\);setBusy\(false\)\}/);});
test('empty hypotheses and fallback count are labelled, not hidden',()=>{
 assert.match(page,/No hypothesis met the citation bar/);
 assert.match(page,/labelled fallback\/error/);});
test('disabled buttons look disabled',()=>{assert.match(css,/button:disabled\{background:#e5e7eb/);});
test('footer links the GitHub repo and demo video',()=>{
  assert.match(page,/<a href="https:\/\/github\.com\/pintu544\/incident-copilot"[^>]*>GitHub repo<\/a>/);
  assert.match(page,/<a href="https:\/\/youtu\.be\/RlB5nsNZrQ8"[^>]*>Demo video<\/a>/);
});
test('Produck auth status is shown in the UI',()=>{
  assert.match(page,/Produck auth:/);
  assert.match(page,/produckAuth/);
});
test('advisories are rendered separately from ranked causes',()=>{
  assert.match(page,/Security advisories/);
  assert.match(page,/not treated as the cause of this runtime error/);
});
test('unrelated search hits can be shown as related reading, not causes',()=>{
  assert.match(page,/Related reading/);
  assert.match(page,/relatedReading/);
});
test('UI shows discovery candidates and per-service summary',()=>{
  assert.match(page,/Dynamic discovery/);
  assert.match(page,/serviceSummary/);
  assert.match(page,/ranked candidates/);
});
