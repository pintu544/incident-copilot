'use client';
import {useState} from 'react';
import {Siren,Search,Play,CheckCircle2,AlertTriangle,XCircle,GitCommitHorizontal,RotateCcw,Copy,Send,ShieldAlert,Loader2,ExternalLink} from 'lucide-react';
const DEMO={repo:'pintu544/incident-copilot-demo',error:"TypeError: Cannot read properties of undefined (reading 'trim')\n    at normalizeEmail (src/checkout.js:5:16)\n    at buildCheckout (src/checkout.js:8:18)"};
const STEPS=['Parsing error','Discovering services via Produck search','Reading recent commits','Checking vulnerabilities (OSV)','Upstream outage check (Exa/HN)','Deployments','Ranking hypotheses with citations'];
export default function Page(){
  const [repo,setRepo]=useState(''); const [error,setError]=useState('');
  const [busy,setBusy]=useState(false); const [data,setData]=useState(null); const [err,setErr]=useState('');
  const [copied,setCopied]=useState(false); const [discord,setDiscord]=useState('');
  async function run(r,e){
    setBusy(true);setErr('');setData(null);setDiscord('');
    try{const res=await fetch('/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({repo:r,error:e})});
      const j=await res.json(); if(!res.ok) throw new Error(j.error||'Analysis failed'); setData(j);
    }catch(x){setErr(x.message)} finally{setBusy(false)}
  }
  async function postDiscord(){
    setDiscord('Posting…');
    try{const res=await fetch('/api/discord',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:data.triageText})});
      const j=await res.json(); setDiscord(j.posted?'Posted to Discord ✓':(j.error||'Not posted'));
    }catch(x){setDiscord(x.message)}
  }
  const icon=s=>s==='ok'?<CheckCircle2 size={16} className="ok"/>:s==='error'?<XCircle size={16} className="bad"/>:<AlertTriangle size={16} className="warn"/>;
  return <main>
    <header><div className="brand"><Siren size={22}/><div><h1>Incident Copilot</h1><p>Root cause &amp; rollback — agent picks the best service per subtask via Produck <code>search</code>/<code>execute</code>. Human approves everything; nothing auto-executes.</p></div></div></header>
    <div className="grid">
      <section className="panel">
        <label>GitHub repo</label>
        <input value={repo} onChange={e=>setRepo(e.target.value)} placeholder="owner/repo"/>
        <label>Production error / stack trace</label>
        <textarea rows={7} value={error} onChange={e=>setError(e.target.value)} placeholder="Paste the real error…"/>
        <div className="row">
          <button className="primary" disabled={busy} onClick={()=>run(repo,error)}>{busy?<Loader2 size={16} className="spin"/>:<Play size={16}/>} Triage incident</button>
          <button disabled={busy} onClick={()=>{setRepo(DEMO.repo);setError(DEMO.error);run(DEMO.repo,DEMO.error)}}>Try seeded demo incident</button>
        </div>
        <p className="hint">Demo repo is Pintu&apos;s own, with a seeded, labelled bad commit. No simulator, no fake telemetry — every step below is a real API call or a labelled fallback.</p>
        {err&&<p className="err">{err}</p>}
        {busy&&<div className="loader"><div className="bar"><span/></div>{STEPS.map((s,i)=><p key={s} style={{animationDelay:(i*0.7)+'s'}}><Loader2 size={14} className="spin"/> {s}</p>)}</div>}
        {data&&<><h2><Search size={16}/> Agent trace</h2><ol className="trace">{data.trace.map(t=><li key={t.id}>{icon(t.status)}<div><b>{t.id} · {t.step}</b> <span className="via">{t.service} · {t.via}</span><p>{t.detail}</p></div></li>)}</ol></>}
      </section>
      <section className="panel">
        {!data&&!busy&&<div className="empty"><ShieldAlert size={28}/><p>Verdict, ranked hypotheses and the rollback card appear here — each claim cited to a trace step.</p></div>}
        {data&&<>
          <h2>Ranked root-cause hypotheses</h2><p className="hint">{data.synthesis}</p>
          {data.hypotheses.map((h,i)=><article key={i} className="hyp"><div className="row"><span className={'chip '+h.confidence}>{h.confidence}</span><span className="chip kind">{h.kind}</span><span className="via">cites {h.citations.join(', ')||'—'}</span></div><h3>{h.title}</h3>{h.detail&&<p>{h.detail}</p>}</article>)}
          {data.suspect&&<article className="card"><h3><GitCommitHorizontal size={16}/> Suspect commit</h3><p><a href={data.suspect.url} target="_blank" rel="noreferrer">{data.suspect.sha.slice(0,7)} <ExternalLink size={12}/></a> {data.suspect.message}</p><p className="hint">{data.suspect.why.join('; ')}</p></article>}
          {data.rollback&&<article className="card rollback"><h3><RotateCcw size={16}/> Rollback recommendation</h3><p>Revert to <a href={data.rollback.url} target="_blank" rel="noreferrer">{data.rollback.sha.slice(0,7)}</a> — {data.rollback.message}</p><p className="hint">Recommendation only. A human approves and executes the rollback.</p></article>}
          <h2>Triage card</h2><pre className="triage">{data.triageText}</pre>
          <div className="row">
            <button onClick={async()=>{await navigator.clipboard.writeText(data.triageText);setCopied(true)}}><Copy size={15}/> {copied?'Copied ✓':'Copy triage card'}</button>
            <button onClick={postDiscord}><Send size={15}/> Post to Discord</button>
          </div>
          {discord&&<p className="hint">{discord}</p>}
          {!data.discordConfigured&&<p className="hint">Discord webhook not configured on server (DISCORD_WEBHOOK_URL) — copy-ready card above is the fallback.</p>}
        </>}
      </section>
    </div>
    <footer>Built for Quackathon · Produck search/execute · GitHub · OSV · Exa · Hacker News · Nebius · fallbacks always labelled</footer>
  </main>;
}
