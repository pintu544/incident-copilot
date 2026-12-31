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
