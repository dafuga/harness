// Lists, per Hub page, every Svelte/TS component file it reaches and each wiring line.
// Run from a Harness checkout: bun ~/hub-json-pages/capture/scan.ts <outdir>
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
const root = process.cwd(), out = process.argv[2]!;
const reg = JSON.parse(readFileSync('designs/page-operations.json','utf8')).pages;
const entries: Record<string,string> = Object.fromEntries(Object.entries<any>(reg).map(([k,v])=>[k,v.entry]));
const hub='packages/hub/src/components/', rep='packages/reports/src/components/projects-sessions/hub-home/';
Object.assign(entries,{ shell: hub+'projects-sessions/HubHome.svelte', dialogs: rep+'HubHomeDialogs.svelte', dock: hub+'projects-sessions/HubAgentDock.svelte', native: hub+'accounts-access/HubNativeHandoffRouteView.svelte', about: hub+'public-site/AboutHostPage.svelte' });
const alias: Record<string,string> = {'$reports/':'packages/reports/src/','$desktop/':'packages/desktop/src/','$shared/':'packages/reports/src/components/','$lib/':'packages/hub/src/lib/'};
function find(from:string,spec:string){ let p=''; const a=Object.keys(alias).find(k=>spec.startsWith(k)); if(a)p=alias[a]+spec.slice(a.length); else if(spec.startsWith('.'))p=relative(root,resolve(dirname(from),spec)); else return; return [p,p+'.ts',p+'.svelte.ts',p+'/index.ts'].find(f=>existsSync(f)&&/\.(svelte|ts)$/.test(f)); }
const pats:[string,RegExp][]=[['state',/\$state\b/],['derived',/\$derived/],['effect',/\$effect|onMount/],['read/write',/\bfetch\(|\.(get|send)\(|api\(|Fetch\(|EventSource|localStorage|storage\./],['if',/\{[#:](if|else if)/],['each',/\{#each/],['handler',/\bon[a-z]+=\{|bind:/i],['async',/async |await /]];
for(const [page,entry] of Object.entries(entries)){
  const seen=new Set<string>(); const lines:string[]=[]; const stop=new Set(page==='shell'?Object.values(entries).filter(e=>e!==entry):['packages/hub/src/components/projects-sessions/HubHome.svelte']);
  const walk=(f:string)=>{ if(seen.has(f)||stop.has(f)||/\/atoms\//.test(f))return; seen.add(f); const s=readFileSync(f,'utf8'); for(const m of s.matchAll(/(import|export)\s+(type\s+)?[^;'"]*?from\s*['"]([^'"]+)['"]/g)){ if(m[2])continue; const t=find(f,m[3]!); if(t&&!/\.types\.ts$/.test(t))walk(t);} };
  walk(entry);
  const rows=[...seen].map(f=>{const L=readFileSync(f,'utf8').split('\n'); const hit=pats.map(([n,r])=>[n,L.flatMap((l,i)=>r.test(l)?[i+1]:[])] as const); return {f,n:L.length,hit};});
  lines.push(`# ${page}: ${entry}`,`${rows.filter(r=>r.f.endsWith('.svelte')).length} Svelte files, ${rows.filter(r=>!r.f.endsWith('.svelte')).length} modules`,'');
  for(const r of rows) lines.push(`- ${r.f} (${r.n})`+(r.f.endsWith('.svelte')?' '+r.hit.filter(h=>h[1].length).map(h=>`${h[0]}:${h[1].join(',')}`).join(' | '):''));
  writeFileSync(join(out,page+'.scan.md'),lines.join('\n')+'\n');
  console.log(page,rows.filter(r=>r.f.endsWith('.svelte')).length,rows.length);
}
