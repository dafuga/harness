// @harness-uid u_vo4gm3kydv
// Server and client compile the same Svelte tree and subscribe to the same view model.
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import type { PreprocessorGroup } from 'svelte/compiler';
import type { Principal } from '../packages/engine/src/index';

// Match the Hub's native atom settings. Vite's TypeScript preprocessing belongs to Vite only.
export async function hubAtoms(): Promise<PreprocessorGroup> {
	const { default: config } = await import(
		new URL('../packages/hub/svelte.config.js', import.meta.url).href
	);
	const groups: PreprocessorGroup[] = [config.preprocess].flat();
	const atoms = groups.find((group) => group?.name === 'harness-atomic-components');
	if (!atoms?.markup) throw Error('Hub has no native atom preprocessor');
	return atoms;
}

export const interSheet = '.cache/harness/219kpy/inter.css';

export const serverEntry = `
import {render} from 'svelte/server';
import {resolveQuery,seedRows} from 'query';
export function renderData(data,connection){
 const {body,head}=render(Fixture,{props:present(data,connection)});
 return {body,head};
}
export function designPage(rows,custom){
 const data=custom?rows:seedRows(rows);
 const {body,head}=render(Fixture,{props:present(data)});
 return {status:200,body,head,data};
}
export async function serverPage(principal,read,pageQuery){
  const result=await resolveQuery(pageQuery,principal,read);
  if(result.status!==200)return {status:result.status,html:'Access denied'};
  const props=present(result.data);
  const {body,head}=render(Fixture,{props});
  return {status:200,body,head,data:result.data};
}`;
export const clientEntry = `
import {hydrate} from 'svelte';
const rows=JSON.parse(document.querySelector('#initial').textContent);
const connection=document.querySelector('#connection');
const props=present(rows,connection?JSON.parse(connection.textContent):undefined);
hydrate(Fixture,{target:document.querySelector('#sample'),props,recover:false});
props.start();`;
export async function publishDemo({
	out,
	rows,
	css,
	js,
	server,
	custom
}: {
	out: string;
	rows: object;
	custom: boolean;
	css: string;
	js: string;
	server: string;
}) {
	const path = out + '/server.cjs';
	writeFileSync(path, server);
	const { designPage } = createRequire(import.meta.url)(path);
	const fonts = existsSync(interSheet) ? readFileSync(interSheet, 'utf8') : '';
	const tokens = readFileSync('packages/reports/src/lib/styles/app-tokens.css', 'utf8');
	writeFileSync(out + '/client.js', js);
	writeFileSync(out + '/client.css', fonts + tokens + css);
	const result = designPage(rows, custom);
	writeFileSync(out + '/design.html', documentFor(out, result, custom));
}

function documentFor(
	out: string,
	result: { head: string; body: string; data: unknown },
	custom = false
) {
	const js = readFileSync(out + '/client.js', 'utf8');
	const css = readFileSync(out + '/client.css', 'utf8');
	const escaped = JSON.stringify(result.data).replaceAll('<', '\\u003c');
	return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${custom ? out.split('/').at(-1) : 'Plans'} · mock data</title>
<style>${css}</style>${result.head}</head><body><div id="sample">${result.body}</div>
<script type="application/json" id="initial">${escaped}</script>
<script>${js.replaceAll('</script', '<\\/script')}</script></body></html>`;
}

export function mockData(out: string) {
	const text = readFileSync(out + '/design.html', 'utf8');
	const data = text.match(
		/<script type="application\/json" id="initial">([\s\S]*?)<\/script>/
	)?.[1];
	if (!data) throw Error('Missing design data');
	return JSON.parse(data);
}
export async function publishPlan(
	out: string,
	request: ReturnType<typeof import('./UIPlanFactory.pageData').plansData>['query']
) {
	const { serverPage } = createRequire(import.meta.url)(out + '/server.cjs');
	const owner: Principal = {
		actor: 'mock-owner',
		owner: 'mock-owner',
		workspace: 'plans',
		grants: ['plans:read', 'plans:detail']
	};
	const denied = await serverPage(
		{ ...owner, grants: [] },
		async () => assert.fail('Unauthorized source read'),
		request
	);
	assert.equal(denied.html, 'Access denied');
	const result = await serverPage(owner, async () => mockData(out), request);
	assert.equal(result.status, 200);
	writeFileSync(out + '/index.html', documentFor(out, result));
}
