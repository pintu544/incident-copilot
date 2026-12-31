import './globals.css';
export const metadata={
  title:'Incident Copilot — root cause & rollback, with evidence',
  description:'Paste a production error and repo. An agent searches Produck for the best available route per subtask and executes it and returns ranked, cited root-cause hypotheses plus a rollback recommendation a human approves.',
  openGraph:{title:'Incident Copilot — root cause & rollback, with evidence',
    description:'Produck search selects routes by auth readiness; execute runs them. Ranked, cited hypotheses. Human approves the rollback.',
    type:'website',url:'https://incidentscopilot.xyz'},twitter:{card:'summary_large_image',title:'Incident Copilot',description:'Produck search/execute root-cause and rollback triage, with cited evidence.'},
  icons:{icon:'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22" fill="%23450a0a"/><circle cx="50" cy="42" r="17" fill="none" stroke="%23f87171" stroke-width="9"/><rect x="30" y="68" width="40" height="9" rx="4" fill="%23f87171"/></svg>'},
};
export const viewport={width:'device-width',initialScale:1,themeColor:'#0a0e13'};
export default function RootLayout({children}){
  return <html lang="en"><head>
    <link rel="preconnect" href="https://fonts.googleapis.com"/>
    <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous"/>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap" rel="stylesheet"/>
  </head><body>{children}</body></html>;
}
