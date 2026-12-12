import { execFileSync, spawnSync } from 'node:child_process';
import { realpathSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, expect, test, vi } from 'vitest';
import { factoryRepos, git } from './support/factories/factoryDesignRepo';

const repos = factoryRepos();
const bun = execFileSync('which', ['bun'], { encoding: 'utf8' }).trim();
const appRoot = 'packages/hub/src';
const folder = appRoot + '/components/projects-sessions/';
const card = appRoot + '/built/components/shared-primitives/CardFrame.svelte';
const scope = {
	page: 'Vault',
	appRoot,
	routePath: appRoot + '/routes/+page.svelte',
	entryPath: folder + 'HubHome.svelte',
	targetPaths: ['VaultView', 'VaultRequests', 'VaultChief'].map((n) => folder + n + '.svelte'),
	mount: 'Wire HubHome through the onOpenVault callback in the synthetic workspace.',
	dataNeeds: 'Only authorized synthetic summaries. Empty means unavailable.',
	actions: ['Pending or History', 'Back to Home'],
	gaps: ['No request details.']
};
const dataKey = 'infer-data output: non-visual data and behaviour needs';
const fields = { content: 'Tile', test: null, hash: null, rows: null };
const name = 'CardFrame';
const frame = { name, componentName: name, path: card, sharedLibraryPath: card };
const shared = { ...fields, ...frame, usedInSections: ['tile0'], sharedDependencies: [] };
const sections = scope.targetPaths.map((path, i) => ({
	...fields,
	id: 'tile' + i,
	title: 'Tile ' + i,
	path,
	componentName: basename(path, '.svelte'),
	sharedDependencies: [shared.name]
}));
const ids = [...sections.map((s) => s.id), shared.name];
const rect = { x: 10, width: 90, height: 50 };
const bounds = ids.map((id, i) => ({ ...rect, selector: '#' + id, y: 10 + i * 60 }));
const artboardId = 'desktop';
const batchId = 'batch-1';
const sizes = { desktop: [1440, 900], tablet: [768, 1024], phone: [390, 844] };
const html = ids.map((id) => '<article id="' + id + '">Fixture</article>').join('');
const manifest = {
	page: 'Vault',
	approved: true,
	sharedLibraryIndex: [shared],
	repoModules: [{ name: 'Home', path: scope.entryPath }],
	artboards: Object.entries(sizes).map(([id, [width, height]]) => ({ id, width, height, html }))
};
const read = (file: string) => readFileSync(file, 'utf8');
const steps = 'output/built-factories/UIPlanFactory/steps';
function sample(id: string) {
	const rows = JSON.parse(read(resolve(steps, id, 'samples.json')));
	return rows[id + ':ai-success'].$model.reply;
}
function replies(fault: string) {
	const tiles = globalThis.structuredClone(sections);
	if (fault === 'section') tiles[0].path = 'packages/other/src/VaultView.svelte';
	if (fault === 'name') tiles[0].componentName = 'Elsewhere';
	if (fault === 'missing') tiles.pop();
	const needs = fault === 'data' ? 'Invented billing details' : scope.dataNeeds;
	const path = fault === 'shared' ? scope.entryPath : card;
	const passed = { artboardId, batchId, status: 'pass', issues: [] };
	return [
		{ [dataKey]: needs },
		{ 'plan-sections output: page main sections': tiles },
		{ 'plan-shared output: shared components': [{ ...shared, path }] },
		{
			'selected DOM elements per main section and shared component': Object.fromEntries(
				ids.map((id, i) => [id, { artboardId, selector: bounds[i].selector }])
			),
			'union bounding box crops': Object.fromEntries(
				bounds.map(({ selector: _selector, ...box }, i) => [ids[i], { artboardId, ...box }])
			)
		},
		{
			'vision-checked crops': ids.map((id) => ({ id, ...passed })),
			'crop batch verdicts': [{ batchId, verdict: 'pass', notes: 'Fixture bounds' }]
		},
		...['plan-change-fit', 'review-parts-sheet', 'check-tables-and-pictures'].map(sample)
	];
}
function write(file: string, body: string | Buffer) {
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, body, { mode: 0o700 });
}
function stubs(root: string, fault: string) {
	write(join(root, 'tracker'), '#!/bin/sh\necho "Rework feedback: Check header"\n');
	write(join(root, 'answers'), JSON.stringify(replies(fault)));
	write(
		join(root, 'codex'),
		`#!${process.execPath}
const fs=require('node:fs'),path=__dirname+'/calls',out=process.argv.indexOf('--output-last-message');
fs.writeFileSync(__dirname+'/invoked','1');
if(process.argv[2]==='login'){console.error('Logged in using ChatGPT');process.exit(0)}
if(process.argv[2]!=='exec'||out<0||!process.argv.includes('gpt-6-luna')||!process.argv.includes('--json'))process.exit(81);
const calls=fs.existsSync(path)?JSON.parse(fs.readFileSync(path,'utf8')):[];
const schema=process.argv.indexOf('--output-schema');
if(!calls.length&&schema>0)fs.copyFileSync(process.argv[schema+1],__dirname+'/infer-schema');
fs.writeFileSync(path,JSON.stringify([...calls,fs.readFileSync(0,'utf8')]));
fs.writeFileSync(process.argv[out+1],JSON.stringify(JSON.parse(fs.readFileSync(__dirname+'/answers','utf8'))[calls.length]));
console.log(JSON.stringify({type:'turn.completed'}));
`
	);
	for (const [width, height] of Object.values(sizes)) {
		const image = new PNG({ width, height });
		image.data.fill(Buffer.from('f6f7f8ff'.repeat(12) + '134f73ff'.repeat(4), 'hex'));
		write(join(root, width + '.png'), PNG.sync.write(image));
	}
	const browser = `exports.chromium={launch:async()=>({close:async()=>{},newContext:async({viewport})=>({
 route:async()=>{},close:async()=>{},newPage:async()=>({setContent:async()=>{},evaluate:async()=>${JSON.stringify(bounds)},
 screenshot:async({path})=>require('node:fs').copyFileSync(__dirname+'/../../'+viewport.width+'.png',path)
 })})})};`;
	write(join(root, 'node_modules/playwright/index.js'), browser);
}
afterEach(() => {
	vi.unstubAllEnvs();
	repos.cleanup();
});
const gitEnv = { GIT_ALLOW_PROTOCOL: 'file', GIT_CONFIG_GLOBAL: '/dev/null' };
function run(fault = '', applicationScope: typeof scope | null = scope) {
	for (const [k, v] of Object.entries(gitEnv)) vi.stubEnv(k, v);
	const root = realpathSync(repos.make('public-scope-'));
	const file = (name: string) => join(root, name);
	stubs(root, fault);
	write(
		file(scope.routePath),
		'<script>import HubHome from "../components/projects-sessions/HubHome.svelte";</script><HubHome />'
	);
	write(file(scope.entryPath), '<main>Synthetic</main>');
	write(file(card), '<article>Card</article>');
	git(root, 'add', 'packages');
	git(root, 'commit', '-qm', 'chore: app');
	git(root, 'init', '--bare', '-q', 'origin.git');
	git(root, 'remote', 'add', 'origin', file('origin.git'));
	git(root, 'switch', '-q', '-c', 'plan/testitem');
	write(file('manifest.json'), JSON.stringify(manifest));
	const prior = { approved: true, id: 'prior', sections: ['tile0'] };
	const base = { pageExists: true, 'earlier approved board': prior };
	const inputs = applicationScope ? { ...base, applicationScope } : base;
	write(file('inputs.json'), JSON.stringify(inputs));
	const flags = ['plan', 'ui', 'Vault', '--model', 'gpt-6-luna'];
	const files = ['--manifest', 'manifest.json', '--inputs', 'inputs.json'];
	const args = [...flags, ...files, '--item', 'testitem', '--out', 'result', '--json'];
	const env = { ...gitEnv, HOME: root, PATH: root + ':/usr/bin:/bin', HARNESS_BUILD_MOCK: '0' };
	const options = { cwd: root, env, timeout: 30000, maxBuffer: 16000000 };
	const cli = [resolve('src/index.ts'), ...args];
	const result = spawnSync(bun, cli, { ...options, encoding: 'utf8' });
	if (result.error) throw result.error;
	const calls: string[] = existsSync(file('invoked')) ? JSON.parse(read(file('calls'))) : [];
	const log = file('result/run-receipt.json');
	const receipt = existsSync(log) ? JSON.parse(read(log)) : undefined;
	const plan = file('result/files/output/build-plans/Vault/run-1/plan.json');
	return { calls, plan, receipt, result, schema: file('infer-schema') };
}
test.each([true, false])('public plan scope opt-in %s', (scoped) => {
	const { calls, plan, receipt, result } = run('', scoped ? scope : null);
	expect(result.status, receipt?.stoppedAt ?? result.stderr).toBe(0);
	expect(JSON.parse(result.stdout)).toEqual(receipt);
	expect(receipt).toMatchObject({ status: 'passed', paidCalls: 0 });
	const saved = JSON.parse(read(plan));
	if (!scoped) {
		expect(saved).not.toHaveProperty('applicationScope');
		expect(calls.join('')).not.toContain('applicationScope');
		return;
	}
	expect(calls).toHaveLength(8);
	for (const prompt of calls.slice(0, 2)) {
		const [prefix, facts] = prompt.split('\n\nFacts:\n');
		expect(prefix).toContain('Verified applicationScope');
		expect(prefix.split('\n')).toContain(JSON.stringify(scope));
		expect(facts).toContain('DOM element inventory');
		expect(facts).not.toContain('applicationScope');
	}
	const { routePath, entryPath, mount } = scope;
	const viewPath = scope.targetPaths[0];
	expect(receipt.actions.map((a: { request: unknown }) => a.request)).toContainEqual(
		expect.objectContaining({ content: read(plan) })
	);
	expect(saved.applicationScope).toEqual(scope);
	expect(saved).toMatchObject({
		integration: { routePath, entryPath, viewPath, mount, status: 'pending' },
		dataNeeds: scope.dataNeeds,
		sections,
		shared: [{ name: shared.name, path: card }]
	});
});
test.each([
	{ entryPath: folder + 'Missing.svelte' },
	{ routePath: appRoot + '/routes/lost/+page.svelte' },
	{ targetPaths: [folder + '../Escape.svelte'] },
	{ targetPaths: ['packages/other/src/Escape.svelte'] }
])('rejects invalid input %j before subscription', (patch) => {
	const { result, calls, plan } = run('', { ...scope, ...patch });
	expect(result.status).toBe(1);
	expect(result.stderr + result.stdout).toMatch(/applicationScope/);
	expect(calls).toEqual([]);
	expect(existsSync(plan)).toBe(false);
});
test.each([
	['section', 'plan-sections'],
	['name', 'plan-sections'],
	['missing', 'plan-sections'],
	['data', 'infer-data'],
	['shared', 'plan-shared']
])('rejects %s response before save', (fault, step) => {
	const { result, plan, receipt, schema } = run(fault);
	expect(result.status).toBe(1);
	expect(receipt.stoppedAt).toBe(step);
	const field = JSON.parse(read(schema)).properties[dataKey];
	if (field.enum !== undefined) expect(field.enum).toEqual([scope.dataNeeds]);
	const strict = fault === 'shared' || (fault === 'data' && field.enum !== undefined);
	const errorCode = strict ? 'E_MODEL_OUTPUT' : 'E_PLAN_SCOPE';
	expect(receipt.steps).toContainEqual(
		expect.objectContaining({ stepId: step, status: 'failed', errorCode })
	);
	expect(existsSync(plan)).toBe(false);
});
