import {isDiscordWebhook} from '../../../lib/incident.mjs';
export const runtime='nodejs';
const hits=new Map();
export async function POST(req){
  const ip=req.headers.get('x-forwarded-for')?.split(',')[0]||'local'; const now=Date.now();
  const recent=(hits.get(ip)||[]).filter(t=>now-t<600000);
  if(recent.length>=5) return Response.json({error:'Rate limit: try again in a few minutes.'},{status:429});
  recent.push(now); hits.set(ip,recent);
  const url=process.env.DISCORD_WEBHOOK_URL;
  if(!url) return Response.json({configured:false,error:'DISCORD_WEBHOOK_URL not set on the server. Use the copy-ready triage card in the UI.'},{status:200});
  if(!isDiscordWebhook(url)) return Response.json({configured:false,error:'DISCORD_WEBHOOK_URL is not a valid Discord webhook URL.'},{status:500});
  const {text}=await req.json().catch(()=>({}));
  if(!text||typeof text!=='string') return Response.json({error:'No triage text.'},{status:400});
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({content:text.slice(0,1900)}),signal:AbortSignal.timeout(15000)});
  if(!r.ok) return Response.json({configured:true,error:'Discord returned '+r.status},{status:502});
  return Response.json({configured:true,posted:true});
}
