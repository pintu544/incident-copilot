'use client';
import {useEffect,useRef,useState} from 'react';
import {Siren,Search,Play,CheckCircle2,AlertTriangle,XCircle,GitCommitHorizontal,RotateCcw,Copy,Send,ShieldAlert,Loader2,ExternalLink,Check,Lightbulb,ClipboardCheck,Trash2,Square,ArrowRight,CircleDot} from 'lucide-react';
const DEMO={repo:'pintu544/incident-copilot-demo',error:"TypeError: Cannot read properties of undefined (reading 'trim')\n    at normalizeEmail (src/checkout.js:5:16)\n    at buildCheckout (src/checkout.js:8:18)"};
const STEPS=['Parsing the error','Discovering services via Produck search','Reading recent commits','Checking vulnerabilities (OSV)','Upstream outage check (Exa / Hacker News)','Checking deployments','Ranking hypotheses with citations'];
const CONF={high:90,medium:55,low:25};
export default function Page(){
  const [repo,setRepo]=useState(''); const [error,setError]=useState('');
  const [busy,setBusy]=useState(false); const [data,setData]=useState(null); const [err,setErr]=useState(''); const [errTitle,setErrTitle]=useState('Triage failed.');
  const [fieldErr,setFieldErr]=useState({}); const [copied,setCopied]=useState(false);
  const [discord,setDiscord]=useState(''); const [posting,setPosting]=useState(false);
  const [elapsed,setElapsed]=useState(0); const abortRef=useRef(null); const verdictRef=useRef(null);
  const [auth,setAuth]=useState({produckConfigured:null,produckAuth:'checking'});
  useEffect(()=>{if(!busy)return;setElapsed(0);const t=setInterval(()=>setElapsed(s=>s+1),1000);return()=>clearInterval(t)},[busy]);
  useEffect(()=>{if(data)verdictRef.current?.focus({preventScroll:false})},[data]);
  useEffect(()=>{fetch('/api/analyze').then(r=>r.json()).then(j=>setAuth({produckConfigured:!!j.produckConfigured,produckAuth:j.produckAuth||(j.produckConfigured?'configured':'missing')})).catch(()=>setAuth({produckConfigured:false,produckAuth:'unknown'}))},[]);
  function validate(r,e){
    const f={};
    if(!/^[\w.-]+\/[\w.-]+$/.test(r.trim())&&!/github\.com[/:][\w.-]+\/[\w.-]+/.test(r.trim()))f.repo='Enter a GitHub repo as owner/repo.';
    if(!e.trim())f.error='Paste the production error or stack trace.';
    setFieldErr(f); return !Object.keys(f).length;
  }
  async function run(r,e){
    if(!validate(r,e))return;
    setBusy(true);setErr('');setData(null);setDiscord('');setCopied(false);
    const ctl=new AbortController(); abortRef.current=ctl;
    let timedOut=false;
    const timer=setTimeout(()=>{timedOut=true;ctl.abort()},120000);
    try{const res=await fetch('/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({repo:r,error:e}),signal:ctl.signal});
      const j=await res.json(); if(!res.ok)throw new Error(j.error||'Analysis failed. Try again.'); setData(j);
    }catch(x){
      if(timedOut){setErrTitle('Triage timed out.');setErr('No verdict after 2 minutes. The providers may be slow - retry, or run the seeded demo.')}
      else if(x.name==='AbortError'){setErrTitle('Triage canceled.');setErr('No verdict was produced and nothing was changed. Run again when ready.')}
      else{setErrTitle('Triage failed.');setErr(x.message)}
    } finally{clearTimeout(timer);setBusy(false)}
  }
  async function postDiscord(){
    setPosting(true);setDiscord('Posting to Discord…');
    try{const res=await fetch('/api/discord',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:data.triageText})});
      const j=await res.json(); setDiscord(j.posted?'Posted to Discord.':(j.error||'Not posted. Copy the triage card instead.'));
    }catch(x){setDiscord(x.message)} finally{setPosting(false)}
  }
  async function copyCard(){
    try{await navigator.clipboard.writeText(data.triageText);setCopied(true);setTimeout(()=>setCopied(false),2500)}
    catch{setDiscord('Copy failed — select the triage text and copy it manually.')}
  }
  const statusIcon=s=>s==='ok'?<CheckCircle2 size={17} className="ok" aria-hidden/>:s==='error'?<XCircle size={17} className="bad" aria-hidden/>:<AlertTriangle size={17} className="warn" aria-hidden/>;
  const statusLabel=s=>s==='ok'?'OK':s==='error'?'Error':'Fallback';
  const okCount=data?data.trace.filter(t=>t.status==='ok').length:0;
  const fbCount=data?data.trace.filter(t=>t.status!=='ok').length:0;
  const top=data?.hypotheses?.[0];
  return <main>
    <a className="skip" href="#triage-form">Skip to triage form</a>
    <header className="topbar">
      <div className="brand"><span className="brandmark"><Siren size={20} aria-hidden/></span>
        <div><h1>Incident Copilot</h1><p>Root cause &amp; rollback, with evidence.</p></div></div>
      <div className="topchips" aria-label="How this agent works">
        <span className="chip live"><CircleDot size={13} aria-hidden/> Produck search / execute</span>
        <span className={'chip '+(auth.produckAuth==='configured'?'live':'warn')} title="Produck authentication status">
          {auth.produckAuth==='configured'?'Produck auth: key configured':auth.produckAuth==='checking'?'Produck auth: checking…':auth.produckAuth==='unknown'?'Produck auth: status unavailable':'Produck auth: key missing — labelled fallbacks'}
        </span>
        <span className="chip"><ShieldAlert size={13} aria-hidden/> Human approves — nothing auto-executes</span>
      </div>
    </header>

    <section className="intro" aria-label="What this does">
      <p className="lede">Paste a production error and its repo. The agent <strong>searches Produck for the best available route per subtask</strong> and executes the route it selected, then returns ranked, cited causes and a rollback call for a human to approve.</p>
      <ol className="flow">
        <li><b>1 · Discover</b><span>Produck <code>search</code> picks routes: GitHub, OSV, Exa, Vercel</span></li>
        <li><b>2 · Execute</b><span>Produck <code>execute</code> runs them; fallbacks are labelled, never faked</span></li>
        <li><b>3 · Decide</b><span>Every claim cites a trace step. You approve the rollback.</span></li>
      </ol>
    </section>

    <div className="grid">
      <section className="panel form-panel" id="triage-form" aria-labelledby="form-h">
        <h2 id="form-h">Triage an incident</h2>
        <form onSubmit={e=>{e.preventDefault();run(repo,error)}} noValidate>
          <label htmlFor="repo">GitHub repo</label>
          <input id="repo" name="repo" autoComplete="off" spellCheck={false} value={repo}
            onChange={e=>{setRepo(e.target.value);setFieldErr(f=>({...f,repo:undefined}))}}
            placeholder="owner/repo" aria-invalid={!!fieldErr.repo} aria-describedby={'repo-help'+(fieldErr.repo?' repo-err':'')}/>
          <p className="help" id="repo-help">Public repo, or a full github.com URL.</p>
          {fieldErr.repo&&<p className="field-err" id="repo-err" role="alert">{fieldErr.repo}</p>}

          <label htmlFor="error">Production error / stack trace</label>
          <textarea id="error" name="error" rows={7} spellCheck={false} value={error}
            onChange={e=>{setError(e.target.value);setFieldErr(f=>({...f,error:undefined}))}}
            onKeyDown={e=>{if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();run(repo,error)}}}
            placeholder={'TypeError: Cannot read properties of undefined…\n    at normalizeEmail (src/checkout.js:5:16)'}
            aria-invalid={!!fieldErr.error} aria-describedby={'error-help'+(fieldErr.error?' error-err':'')}/>
          <p className="help" id="error-help">File paths in the trace are matched against recent commits. Ctrl/Cmd + Enter to run.</p>
          {fieldErr.error&&<p className="field-err" id="error-err" role="alert">{fieldErr.error}</p>}

          <div className="row actions">
            <button type="submit" className="primary" disabled={busy}>
              {busy?<Loader2 size={16} className="spin" aria-hidden/>:<Play size={16} aria-hidden/>}
              {busy?'Triaging…':'Triage incident'}</button>
            <button type="button" disabled={busy} onClick={()=>{setRepo(DEMO.repo);setError(DEMO.error);run(DEMO.repo,DEMO.error)}}>
              Try seeded demo incident</button>
            {(repo||error)&&!busy&&<button type="button" className="ghost" onClick={()=>{setRepo('');setError('');setData(null);setErr('');setFieldErr({})}}>
              <Trash2 size={15} aria-hidden/> Clear</button>}
            {busy&&<button type="button" className="ghost" onClick={()=>abortRef.current?.abort()}>
              <Square size={14} aria-hidden/> Cancel</button>}
          </div>
        </form>
        <p className="hint">Demo repo is Pintu&apos;s own, with a seeded, labelled bad commit. No simulator, no fake telemetry — every step is a real API call or a labelled fallback.</p>
        {err&&<div className="banner" role="alert"><XCircle size={17} aria-hidden/><div><b>{errTitle}</b><p>{err}</p>
          <button type="button" onClick={()=>run(repo,error)}>Retry</button></div></div>}
        {busy&&<div className="loader" aria-live="polite">
          <p className="loader-head"><Loader2 size={15} className="spin" aria-hidden/> Agent working — {elapsed}s. Real API calls, usually under a minute.</p>
          <div className="bar" role="progressbar" aria-label="Triage in progress"><span/></div>
          <ol>{STEPS.map(s=><li key={s}>{s}</li>)}</ol><p className="hint">Steps light up in the trace when they actually finish — this list is the plan, not live progress.</p>
        </div>}
      </section>

      <section className="panel verdict-panel" aria-labelledby="verdict-h">
        {!data&&!busy&&<div className="empty">
          <ShieldAlert size={30} aria-hidden/>
          <h2 id="verdict-h">Verdict appears here</h2>
          <ul>
            <li><Lightbulb size={15} aria-hidden/> Ranked root-cause hypotheses, each cited to evidence</li>
            <li><GitCommitHorizontal size={15} aria-hidden/> The suspect commit, and why it is suspect</li>
            <li><RotateCcw size={15} aria-hidden/> A rollback recommendation for human approval</li>
            <li><ClipboardCheck size={15} aria-hidden/> A copy-ready triage card for Discord</li>
          </ul>
          <button type="button" onClick={()=>{setRepo(DEMO.repo);setError(DEMO.error);run(DEMO.repo,DEMO.error)}}>
            Run the seeded demo <ArrowRight size={15} aria-hidden/></button>
        </div>}
        {busy&&<div className="skeleton" aria-hidden><span className="sk w60"/><span className="sk w90"/><span className="sk w75"/><span className="sk card"/><span className="sk card"/></div>}
        {data&&<div ref={verdictRef} tabIndex={-1} className="verdict">
          <div className="verdict-head">
            <h2 id="verdict-h">Verdict</h2>
            <span className="via">{data.repo} · Produck auth: {data.produckAuth||auth.produckAuth} · {okCount}/{data.trace.length} trace steps OK{fbCount?` · ${fbCount} labelled fallback/error`:''} · {data.synthesis}</span>
          </div>
          {top&&<p className="verdict-top">{top.title}</p>}
          {data.serviceSummary&&<p className="service-summary" aria-label="Per-service execution summary">{data.serviceSummary}</p>}
          <p className="pending"><ShieldAlert size={15} aria-hidden/> Pending decision: {data.rollback
            ? <>approve rollback to suspect's parent <code>{data.rollback.sha.slice(0,7)}</code>{', or keep investigating.'}</>
            : 'no rollback recommended on this evidence — keep investigating.'}</p>

          <h3 className="section-h">Ranked root-cause hypotheses</h3>
          {!data.hypotheses.length&&<p className="hint">No hypothesis met the citation bar on this evidence. That is an honest empty result, not a clean bill of health - check the trace below and keep investigating.</p>}
          {data.hypotheses.map((h,i)=><article key={i} className="hyp">
            <div className="row hyp-meta">
              <span className="rank" aria-label={'Rank '+(i+1)}>#{i+1}</span>
              <span className={'chip conf '+h.confidence}>{h.confidence} confidence</span>
              <span className="chip kind">{h.kind==='fact'?<CheckCircle2 size={12} aria-hidden/>:<Lightbulb size={12} aria-hidden/>} {h.kind}</span>
              <span className="cites">cites {h.citations.length?h.citations.map(c=><a key={c} href={'#trace-'+c} className="cite">{c}</a>):'—'}</span>
            </div>
            <div className="meter" role="img" aria-label={h.confidence+' confidence'}><span style={{width:(CONF[h.confidence]||25)+'%'}} className={h.confidence}/></div>
            <h4>{h.title}</h4>{h.detail&&<p>{h.detail}</p>}
          </article>)}

          {!!data.advisories?.length&&<article className="card advisory">
            <h3><ShieldAlert size={16} aria-hidden/> Security advisories</h3>
            <p className="hint">These notes are separate from the root-cause ranking. A CVE in a changed dependency is not treated as the cause of this runtime error.</p>
            <ul className="why">{data.advisories.map(a=><li key={a.title}>{a.title}{a.detail?': '+a.detail:''}{a.citations?.length?' (cites '+a.citations.join(', ')+')':''}</li>)}</ul>
          </article>}

          {data.suspect&&<article className="card suspect">
            <h3><GitCommitHorizontal size={16} aria-hidden/> Suspect commit</h3>
            <p><a href={data.suspect.url} target="_blank" rel="noreferrer"><code>{data.suspect.sha.slice(0,7)}</code> <ExternalLink size={12} aria-hidden/></a> {data.suspect.message}</p>
            {data.suspect.why.length?<ul className="why">{data.suspect.why.map(w=><li key={w}>{w}</li>)}</ul>:<p className="hint">Flagged on timing/file overlap only - no stronger reason recorded.</p>}
            {!!(data.diffEvidence||data.suspect.diffEvidence)?.length&&<div className="diff">
              <p className="hint">Diff evidence from the suspect commit:</p>
              {(data.diffEvidence||data.suspect.diffEvidence).map(s=><div key={s.file} className="diff-file">
                <b>{s.file}</b>
                {s.before?.length?<pre className="diff-before">{s.before.map(l=>'− '+(l.length>180?l.slice(0,177)+'...':l)).join('\n')}</pre>:null}
                {s.after?.length?<pre className="diff-after">{s.after.map(l=>'+ '+(l.length>180?l.slice(0,177)+'...':l)).join('\n')}</pre>:null}
              </div>)}
            </div>}
          </article>}
          {!!data.relatedReading?.length&&<article className="card advisory">
            <h3>Related reading</h3>
            <p className="hint">These search hits do not share the failing symbol, file, repo, or dependency, so they are not ranked as causes.</p>
            <ul className="why">{data.relatedReading.map(r=><li key={(r.url||'')+r.title}>{r.url?<a href={r.url} target="_blank" rel="noreferrer">{r.title}</a>:r.title}</li>)}</ul>
          </article>}
          {data.rollback&&<article className="card rollback">
            <h3><RotateCcw size={16} aria-hidden/> Rollback recommendation</h3>
            <p>Revert to <a href={data.rollback.url} target="_blank" rel="noreferrer"><code>{data.rollback.sha.slice(0,7)}</code> <ExternalLink size={12} aria-hidden/></a> — {data.rollback.message}</p>
            <p className="hint">Recommendation only. A human approves and executes the rollback; this agent changes nothing.</p>
          </article>}

          <h3 className="section-h">Triage card</h3>
          <pre className="triage" tabIndex={0} aria-label="Copy-ready triage card">{data.triageText}</pre>
          <div className="row actions">
            <button type="button" onClick={copyCard}>{copied?<Check size={15} aria-hidden/>:<Copy size={15} aria-hidden/>} {copied?'Copied':'Copy triage card'}</button>
            <button type="button" onClick={postDiscord} disabled={posting||!data.discordConfigured} title={data.discordConfigured?'Post the triage card to Discord':'Discord webhook is not configured on the server'}>
              {posting?<Loader2 size={15} className="spin" aria-hidden/>:<Send size={15} aria-hidden/>} Post to Discord</button>
          </div>
          <p className="hint" aria-live="polite">{discord||(!data.discordConfigured
            ?'Discord webhook is not configured on the server — the copy-ready card above is the fallback.'
            :'Posts the card above to the configured Discord channel.')}</p>
        </div>}
      </section>
    </div>

    {data&&!!data.discovery?.length&&<section className="panel discovery-panel" aria-labelledby="discovery-h">
      <div className="verdict-head"><h2 id="discovery-h"><Search size={16} aria-hidden/> Dynamic discovery</h2>
        <span className="via">Each Produck search query, the ranked candidates it returned, and why one route was chosen.</span></div>
      <ol className="discovery">{data.discovery.map(d=><li key={d.task}>
        <p><b>{d.task}</b> · query <code>{d.query}</code>{d.provider?' · provider '+d.provider:''}</p>
        {!!d.providers?.length&&<p className="hint">Provider ranking: {d.providers.map(p=>(p.provider||'?')+(p.auth_status?' ['+p.auth_status+']':'')).join(' · ')}</p>}
        <ol className="cands">{(d.candidates||[]).map((c,i)=><li key={(c.routeId||c.path||i)+'-'+i}>
          #{i+1} <code>{c.routeId||c.path||'candidate'}</code> {c.method||''} {c.path||''} {c.auth_status?'['+c.auth_status+']':''} {c.score!=null?'score '+c.score:''}
        </li>)}</ol>
        <p className="hint">{d.reason||'No candidate chosen.'}</p>
      </li>)}</ol>
    </section>}

    {data&&<section className="panel trace-panel" aria-labelledby="trace-h">
      <div className="verdict-head"><h2 id="trace-h"><Search size={16} aria-hidden/> Agent trace</h2>
        <span className="via">Produck search discovers each route, execute runs it. Fallbacks and provider quirks stay visible.</span></div>
      <ol className="trace">{data.trace.map(t=><li key={t.id} id={'trace-'+t.id}>
        {statusIcon(t.status)}
        <div className="trace-body">
          <p className="trace-title"><code>{t.id}</code> <b>{t.step}</b>
            <span className={'chip status '+t.status}>{statusLabel(t.status)}</span>
            <span className="via">{t.service} · {t.via}</span></p>
          <p>{t.detail}</p>
        </div></li>)}</ol>
    </section>}
    <footer>
      Built for Quackathon · Produck search/execute · GitHub · OSV · Exa · Hacker News · Nebius · fallbacks always labelled
      <span className="footer-links">
        <a href="https://github.com/pintu544/incident-copilot" target="_blank" rel="noreferrer">GitHub repo</a>
        {' · '}
        <a href="https://youtu.be/RlB5nsNZrQ8" target="_blank" rel="noreferrer">Demo video</a>
        {' · '}
        <a href="https://incidentscopilot.xyz">Live site</a>
      </span>
    </footer>
  </main>;
}
