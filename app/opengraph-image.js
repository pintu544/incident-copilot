import {ImageResponse} from 'next/og';
export const runtime='edge';
export const alt='Incident Copilot — root cause and rollback, with evidence';
export const size={width:1200,height:630};
export const contentType='image/png';
export default function Image(){
  return new ImageResponse(
    <div style={{width:'100%',height:'100%',display:'flex',flexDirection:'column',justifyContent:'center',padding:80,background:'#0a0e13',color:'#f3f4f6',fontFamily:'sans-serif'}}>
      <div style={{fontSize:34,color:'#f87171',fontWeight:700}}>INCIDENT COPILOT</div>
      <div style={{fontSize:72,fontWeight:800,lineHeight:1.05,marginTop:24}}>Root cause &amp; rollback, with evidence.</div>
      <div style={{fontSize:32,color:'#cbd5e1',marginTop:32}}>Produck search selects the route. Execute runs it. Every claim cites the trace.</div>
      <div style={{fontSize:28,color:'#94a3b8',marginTop:48}}>incidentscopilot.xyz</div>
    </div>,size);
}
