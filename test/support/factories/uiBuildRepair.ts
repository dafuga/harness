import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { expect, vi } from 'vitest';
import type { FactoryRunReceipt } from '../../../src/commands/development-tooling/factory-command/factoryRun.types';
import { git } from './factoryDesignRepo';
import { inventory } from './uiBuildFields';
import { stubBundle } from './uiBuildNewTarget';
import { publicUi } from './uiPlanProject';

export const path = 'src/Checkout.svelte';
const badge = 'src/Badge.svelte';
const part = 'cart';
const script = `<script lang="ts">import type { Entry } from './inventory.types';
let { entries = [] }: { entries: Entry[] } = $props();</script>`;
const link = '<a data-sveltekit-reload href="/?page=orders">Orders</a>';
const label = '<a href="/?view=cart">Cart</a>';
export const valid = script + '<section data-part="cart">' + link + label + '</section>';
export const dynamic = valid.replace(
	link,
	'<a data-sveltekit-reload={entries.length > 0} href={entries[0]?.label ?? "/PRIVATE_FALLBACK"}>Orders</a>'
);
export const fields = valid.replace(link, '{#each entries as entry}<p>{entry.unknown}</p>{/each}');
const links = [
	{ label: 'Orders', href: '/?page=orders' },
	{ label: 'Cart', href: '/?view=cart' }
];
export const ref = 'refs/heads/build/testitem';

function plan(root: string) {
	const planPath = 'plans/plan.json';
	const json = JSON.stringify({
		schemaVersion: 1,
		item: 'testitem',
		name: 'synthetic',
		parts: [part, 'Badge'],
		sections: [
			{
				id: part,
				path,
				componentName: 'Checkout',
				content: 'Checkout links',
				sharedDependencies: ['Badge']
			}
		],
		shared: [
			{
				name: 'Badge',
				path: badge,
				componentName: 'Badge',
				content: 'Badge',
				sharedDependencies: []
			}
		]
	});
	const image = new PNG({ width: 64, height: 32, fill: true });
	image.data.fill(255);
	image.data.fill(0, 512, 1024);
	mkdirSync(join(root, 'plans'));
	writeFileSync(join(root, planPath), json);
	writeFileSync(join(root, 'plans/parts-sheet.png'), PNG.sync.write(image));
	writeFileSync(join(root, badge), '<span>Badge</span>');
	git(root, 'add', 'plans', 'src');
	git(root, 'commit', '-qm', 'chore: synthetic navigation plan');
	const planCommit = git(root, 'rev-parse', 'HEAD');
	return { planPath, planCommit, planSha256: createHash('sha256').update(json).digest('hex') };
}

function review(pass: boolean) {
	const verdict = { testerPassed: true, eyeReviewPassed: pass, notes: 'Synthetic review' };
	return {
		'part-review-result': {
			ok: true,
			passed: true,
			summary: 'Synthetic review',
			results: [
				{ part, target: path, ...verdict },
				{ part: 'Badge', target: badge, ...verdict }
			],
			visualFailures: [],
			eyeReview: { reviewedParts: 2, visualFailures: 0, conclusion: 'pass' }
		}
	};
}

// Count actual subscription invocations, including a transport failure before any JSON is written.
const command = `#!${process.execPath}
const fs=require('node:fs'), args=process.argv, out=args.indexOf('--output-last-message');
const data=JSON.parse(fs.readFileSync(__dirname+'/data.json','utf8'));
if(args[2]==='login'&&data.failure==='auth'){
 fs.appendFileSync(__dirname+'/calls','auth\\n');
 process.exit(1);
}
if(args[2]==='login'){ console.error('Logged in using ChatGPT');process.exit(0) }
if(args[2]!=='exec'||out<0||!args.includes('--json'))process.exit(81);
const prompt=fs.readFileSync(0,'utf8'), index=args.indexOf('--output-schema');
const schema=JSON.parse(index<0?prompt.split('Return only JSON matching this schema: ').at(-1):fs.readFileSync(args[index+1],'utf8'));
const key=schema.required[0], log=__dirname+'/calls';
const calls=fs.readFileSync(log,'utf8').trim().split('\\n');
fs.appendFileSync(log,key+'\\n');
if(key==='part-review-result')fs.writeFileSync(__dirname+'/eye',prompt);
let reply=data[key];
if(key==='files'){
 const n=calls.filter(k=>k===key).length;
 fs.writeFileSync(__dirname+'/prompt'+n,prompt);
 if(data.failure==='transport')process.exit(79);
 reply=data.failure==='schema'?{files:[]}:data.files[n];
}
if(!reply)process.exit(82);
fs.writeFileSync(args[out+1],JSON.stringify(reply));
console.log(JSON.stringify({type:'turn.completed'}));
`;

function fakeCommands(root: string, candidates: string[], failure: string) {
	const bin = join(root, 'fake-bin');
	mkdirSync(bin);
	vi.stubEnv('HOME', root).stubEnv('PATH', bin + ':/usr/bin:/bin');
	vi.stubEnv('GIT_ALLOW_PROTOCOL', 'file').stubEnv('GIT_CONFIG_NOSYSTEM', '1');
	vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null').stubEnv('HARNESS_BUILD_MOCK', '0');
	const files = candidates.map((content) => ({
		files: [
			{ path, content },
			{ path: badge, content: '<span data-part="Badge">Badge</span>' }
		]
	}));
	const data = {
		failure,
		files,
		'test-factory-result': { 'test-factory-result': { ok: true, passed: true } },
		'part-review-result': review(failure !== 'eye')
	};
	writeFileSync(join(bin, 'data.json'), JSON.stringify(data));
	writeFileSync(join(bin, 'calls'), '');
	writeFileSync(join(bin, 'codex'), command, { mode: 0o700 });
	writeFileSync(join(bin, 'tracker'), '#!/bin/sh\necho "[testitem] Synthetic checkout"\n', {
		mode: 0o700
	});
}

export function facts(prompt: string) {
	return JSON.parse((prompt.split('Facts:\n').at(-1) ?? '').split('\n\nReturn only JSON')[0]);
}

export function assertFeedback(prompts: string[], feedback: object) {
	expect(prompts).toHaveLength(2);
	for (const prompt of prompts) {
		const instructions = prompt.split('Facts:\n')[0];
		expect(instructions).toMatch(
			/<a (?:data-sveltekit-reload href="\/\?page=orders"|href="\/\?page=orders" data-sveltekit-reload)>Orders<\/a>/
		);
		expect(instructions).toContain(label);
	}
	const initial = facts(prompts[0]);
	expect(initial).not.toHaveProperty('candidate feedback');
	expect(initial.navigation[0]).toEqual({ path, links, callbacks: [], shellControls: [] });
	expect(facts(prompts[1])).toEqual({ ...initial, 'candidate feedback': feedback });
	expect(prompts[1]).not.toMatch(/entry\.unknown|PRIVATE_BAD/);
}

function verifyEye(expected: string) {
	const prompt = readFileSync('fake-bin/eye', 'utf8');
	const input = facts(prompt);
	const checked = input['ui-part-code'];
	expect(JSON.parse(checked).files[0]).toEqual({ path, content: expected });
	expect(input['module-test-result'].codeSha256).toBe(
		createHash('sha256').update(checked).digest('hex')
	);
	expect(prompt).not.toMatch(/PRIVATE_FALLBACK|FORGED|candidate feedback/);
}

export async function build(
	root: string,
	grants: unknown[],
	candidates: string[],
	{ failure = '', prepare }: { failure?: string; prepare?: (root: string) => void } = {}
) {
	fakeCommands(root, candidates, failure);
	stubBundle();
	git(root, 'init', '--bare', '-q', 'origin.git');
	git(root, 'remote', 'add', 'origin', join(root, 'origin.git'));
	git(root, 'switch', '-qc', 'plan/testitem');
	mkdirSync(join(root, 'src'));
	inventory(root);
	prepare?.(root);
	const pins = plan(root);
	grants.push({
		path,
		links,
		shellControls: [],
		sources: { [path]: git(root, 'rev-parse', 'HEAD:' + path) }
	});
	const forgery = { stage: 'navigation', path, reason: 'unknown destination' };
	const supplied = {
		...pins,
		'candidate feedback': forgery,
		candidateAttempt: 0,
		repairFeedback: forgery,
		navigation: [{ path, links: [{ label: 'FORGED', href: '/FORGED' }] }]
	};
	writeFileSync(join(root, 'inputs.json'), JSON.stringify(supplied));
	process.chdir(root);
	const cli = await publicUi('build', ['--inputs', 'inputs.json']);
	const receipt: FactoryRunReceipt = JSON.parse(readFileSync('build/run-receipt.json', 'utf8'));
	const saved = JSON.parse(
		readFileSync('.cache/harness/factory-builds/live/testitem/receipt.json', 'utf8')
	);
	expect(saved).toEqual(receipt);
	expect(cli.status).toBe(receipt.status);
	expect(cli.stoppedAt).toBe(receipt.stoppedAt);
	expect(cli.steps).toEqual(receipt.steps);
	const calls = readFileSync('fake-bin/calls', 'utf8').trim().split('\n');
	const prompts = calls
		.filter((k) => k === 'files')
		.map((_, i) => readFileSync('fake-bin/prompt' + i, 'utf8'));
	if (calls.includes('part-review-result')) verifyEye(candidates[prompts.length - 1]);
	return { cli, receipt, calls, prompts, ...pins };
}
