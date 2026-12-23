// @harness-uid u_yurugnsmzm
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compilePage } from '../packages/engine/src/lib/development-tooling/compiler';
import { atomicComponents } from '../src/templates/development-tooling/atomicPreprocess.js';
import { pageStyles } from './DesignFactory.plansLayout';
import { clientEntry, serverEntry, publishDemo } from './UIBuildFactory.render';
import { fixture } from './DesignFactory.hubBindings';
const entry = `
 import Fixture from './HubFixture.svelte';
 import {resource} from 'resource-store';
 function present(data){
 const model=resource({dataset:data.page,version:1,open:()=>null,validate:x=>x,authorize:s=>s.source==='design'&&s.workspace===data.page&&s.owner==='designer'});
 model.seed(data.scope,data);
 return {model,start(){document.body.dataset.ready='default'}};
 }`;
const css = `
#sample .groups{display:contents}
#sample .board .column{display:grid;gap:10px;align-content:start;min-width:0}
#sample .column h2{font-size:14px;margin:4px}
@media(max-width:960px){
 #sample .board .column:not(.current),#sample .column h2{display:none}
}
@media(min-width:961px){
 #sample .controls.columns{display:none}
 #sample .groups.board{display:grid;gap:10px;grid-auto-flow:column;grid-auto-columns:minmax(168px,1fr);overflow:auto;flex:1}
 #sample .board .column{padding:8px;border:1px solid var(--line);border-radius:16px;overflow:auto;background:#1e1e1d}
 #sample .hs-shell .hs-content:has(.board){height:100%;padding-bottom:20px;position:relative}
 #sample .board .entry .tc{padding:10px;line-height:1.35}
 #sample .hs-content .find-task{position:absolute;right:28px;top:26px;width:240px;padding:9px 14px;font-size:14px}
 #sample .hs-content .controls button{padding:7px 12px}
}
#sample .review .bb-bar,#sample .review .bb-meta{display:flex;align-items:center;gap:8px;flex-wrap:nowrap;min-width:0}
#sample .review .bb-bar{padding:0;background:none;border:0}
#sample .review .bb-envs{flex:none}
#sample .review .bb-address{min-width:0;overflow:hidden}
#sample .review .bb-right{flex:none}
#sample .review .bb-meta .bb-version{font-size:13px}
@media(max-width:640px){#sample .review .bb-meta .bb-address{display:none}}

#sample .canvas{min-height:100vh;align-content:start}
#sample .review{max-width:1120px;margin:auto;padding:12px 16px;display:grid;gap:8px;border-bottom:1px solid var(--line)}
#sample .review-line{display:flex;align-items:center;gap:12px;font-size:14px}
#sample .review-line button{border-radius:24px;background:var(--surface);padding:8px 12px}
#sample .review-line button:last-child{margin-left:auto}
#sample .review-line span{font-size:12px;color:var(--gold)}
#sample .find-task{background:var(--surface);padding:12px 16px;border:1px solid var(--line);border-radius:24px;width:min(420px,100%)}
#sample .entry .meter{display:grid}
#sample .entry .meter-track{display:block;min-width:0}
#sample .gate{--hx-color-background:var(--bg);--hx-color-text:var(--ink);background:var(--bg);font-family:inherit}
#sample .gate .card{background:var(--surface);border:1px solid var(--line2);border-radius:20px}
#sample .gate .pair{display:block;padding:12px;border:1px solid var(--line2);background:var(--raised);border-radius:16px}
#sample [data-page=vault] .entry .li{display:flex;flex-flow:row nowrap;align-items:center;gap:12px}
#sample [data-page=vault] .entry .actions button{background:var(--gold);font-weight:650;color:var(--bg);white-space:nowrap}
#sample [data-page=vault] .entry .actions{flex:none;width:auto;max-width:50%;margin-left:auto}
#sample [data-page=vault] .entry .li>.t{flex:1;min-width:0;width:auto}
#sample [data-page=reminders] .entry .li{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
#sample [data-page=reminders] .entry .li>.t{width:100%;min-width:0}
#sample [data-page=reminders] .entry .actions{display:flex;width:100%;gap:12px}
#sample [data-page=reminders] .entry .actions button{flex:1}

#sample .entry{position:relative;isolation:isolate}
#sample .hs-shell .hs-mock{margin-left:6px}
#sample .oh-group :is(p,h2){margin:0}
#sample .oh-group h2,#sample .oh-group .name{font-size:16px;font-weight:700;line-height:1.3}
#sample .entry .sub,#sample .list-group-status,#sample .mut{font-size:13.5px;color:var(--ink3)}
#sample .entry .li{padding:12px 0}
#sample .entry .li strong{font-weight:650}
#sample .entry .actions{gap:8px}
#sample .entry .actions .ok{color:var(--ok);background:color-mix(in srgb,var(--ok) 12%,transparent)}
#sample .entry .tc{display:grid;gap:8px;background:var(--surface);padding:12px;border:1px solid var(--line);border-radius:14px;font-size:14px}
#sample .tc .top{display:flex;align-items:center;justify-content:space-between;color:var(--ink3);font-size:12px}
#sample .tc .ttl{font-weight:700;text-align:left}
#sample .tc .model{font-size:12px;color:var(--ink2)}
#sample .tc .btn,#sample .entry .chat{justify-self:start;background:var(--raised);border-radius:22px;min-height:40px;padding:0 12px;font-size:13px;font-weight:650}
#sample .segments+h2,#sample .controls+h2{margin:4px 0;font-size:16px}
#sample .entry .pf-box{position:relative;padding:14px;background:var(--surface);border:1px solid var(--line);border-radius:16px}
#sample .entry .activity{margin:0}
#sample .entry .body{gap:4px}
#sample .segments[data-kind=AgentCard]{align-items:start}
#sample .entry .oh-group[data-part=AgentCard]{height:auto;align-content:start}
#sample .entry .oh-group[data-part=AgentCard]>.top{margin:0}
#sample .hs-shell .hs-phone-title{white-space:nowrap}
#sample .hs-main{--oh-muted:var(--ink3);--oh-warn:var(--warn);--oh-ok:var(--ok);--oh-info:var(--info)}
@media(max-width:640px){#sample .hs-content .hs-mock{display:none}#sample .hs-content .hs-phone-title{flex:1}}

#sample .hs-content{gap:14px}
#sample .segments{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(315px,100%),1fr))}
#sample .segments[data-kind=NumberTile]{grid-template-columns:repeat(4,1fr);gap:10px}
#sample .entry{min-width:0}
#sample .entry>.oh-group{height:100%}
#sample .entry+.entry>.li{border-top:1px solid var(--line)}
#sample .oh-tile{display:grid;text-align:left;gap:5px;color:var(--ink3);font-size:13.5px;border:1px solid var(--line);background:var(--surface);border-radius:16px;padding:14px;width:100%}
#sample .oh-tile strong{font-size:30px;color:var(--ink)}
#sample .oh-tile .oh-status{color:var(--warn);font-weight:700}
#sample .controls{display:flex;gap:8px;overflow:auto;max-width:100%}
#sample .controls button{padding:10px 14px;flex:none;background:var(--surface);border:1px solid var(--line);border-radius:24px;font-size:13px;font-weight:600}
#sample .controls [aria-pressed=true]{color:var(--gold);border-color:var(--gold)}
#sample .canvas{display:grid;gap:16px;max-width:1120px;margin:auto;padding:24px 16px}
#sample .canvas>*{min-width:0}
#sample .canvas.light{background:#f5f8fc;--ink:#10213e;--ink3:#455879;--surface:white;--line:#d2dfef;--gold:#1455ae;color:var(--ink)}
#sample .gate .title,#sample .gate .hint{display:none}
#sample .gate .entry{text-align:center}
#sample .gate .controls{justify-content:center;flex-wrap:wrap}
#sample .pair{font:700 42px monospace;letter-spacing:3px}
@media(max-width:700px){#sample .segments[data-kind=NumberTile]{grid-template-columns:repeat(2,1fr)} #sample .canvas .head h1{display:block}}
`;
export async function renderHub(
	out: string,
	rows: ReturnType<typeof import('./DesignFactory.hub').hubPlan>['rows']
) {
	const reports = resolve('packages/reports/src');
	const settings = {
		out,
		parts: reports + '/components/projects-sessions/hub-home',
		virtual: { 'HubFixture.svelte': fixture },
		preprocessors: atomicComponents(),
		alias: {
			$reports: reports,
			$shared: reports + '/components',
			$hub: resolve('packages/hub/src'),
			'resource-store': resolve('packages/engine/src/lib/development-tooling/store.ts'),
			query: resolve('scripts/DesignFactory.query.ts')
		}
	};
	const client = await compilePage('client', { ...settings, entry: entry + clientEntry });
	const server = await compilePage('server', { ...settings, entry: entry + serverEntry });
	const styles = pageStyles(
		readFileSync(
			'output/build-plans/prototypes/harness-hub-final/plans/prototype-snapshot.html',
			'utf8'
		)
	);
	await publishDemo({
		out,
		rows,
		custom: true,
		css: client.css + styles + css,
		js: client.js,
		server: server.js
	});
}
