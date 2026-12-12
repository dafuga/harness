import { Command } from 'commander';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { vi } from 'vitest';
import { BuildCommand } from '../../../src/commands/development-tooling/BuildCommand';
import { git } from './factoryDesignRepo';

const built = resolve('output/built-factories');
const absentEvidence = { test: null, rows: null, hash: null };
const section = 'plan-sections output: page main sections';

function sample(factory: string, id: string) {
	const folder = join(built, factory, 'steps', id);
	const load = (file: string) => JSON.parse(readFileSync(join(folder, file), 'utf8'));
	const rows = load('samples.json');
	const success = load('judge-rows.json').find(
		(row: { scenario?: string }) => !row.scenario || row.scenario === 'success'
	);
	return rows[success.id];
}

function fixtureReply(id: string, reply: Record<string, unknown>) {
	const path = 'src/Checkout.svelte';
	const shared = 'src/PayButton.svelte';
	if (id === 'plan-sections')
		reply[section] = [
			{
				id: 'cart-summary',
				title: 'Cart',
				content: 'Checkout navigation',
				componentName: 'Checkout',
				path,
				sharedDependencies: ['PayButton'],
				test: null,
				hash: null,
				rows: null
			}
		];
	if (id === 'plan-shared')
		reply['plan-shared output: shared components'] = [
			{
				name: 'PayButton',
				componentName: 'PayButton',
				path: shared,
				sharedLibraryPath: shared,
				usedInSections: ['cart-summary'],
				content: 'Pay now',
				sharedDependencies: [],
				...absentEvidence
			}
		];
	cropReply(id, reply);
	if (id === 'code-part') {
		const content =
			'<script lang="ts">let { paymentLabel = "Pay now" }: { paymentLabel: string } = $props();</script><button data-part="PayButton">{paymentLabel}</button>';
		const checkout =
			'<section data-part="cart-summary">\n\tCart · "Café" C:\\checkout\\new\n</section>';
		const cart = { path, content: checkout };
		return { files: [cart, { path: shared, content }] };
	}
	if (id === 'test-part-and-eye-review') {
		const verdict = { testerPassed: true, eyeReviewPassed: true, notes: 'Synthetic review' };
		reply['part-review-result'] = {
			ok: true,
			passed: true,
			summary: 'Synthetic review',
			results: [
				{ part: 'cart-summary', target: path, ...verdict },
				{ part: 'PayButton', target: shared, ...verdict }
			],
			visualFailures: [],
			eyeReview: { reviewedParts: 2, visualFailures: 0, conclusion: 'pass' }
		};
	}
	return reply;
}

function fakeSubscription(root: string) {
	const replies = [];
	for (const factory of ['UIPlanFactory', 'UIBuildFactory', 'TestFactory']) {
		for (const id of readdirSync(join(built, factory, 'steps'))) {
			const reply = sample(factory, id)?.$model?.reply;
			if (!reply) continue;
			replies.push({ id, reply: fixtureReply(id, reply) });
		}
	}
	writeFileSync(join(root, 'replies.json'), JSON.stringify(replies));
	writeFileSync(
		join(root, 'codex'),
		`#!${process.execPath}
const fs = require('node:fs');
if (process.argv[2] === 'login') { console.error('Logged in using ChatGPT'); process.exit(0); }
if (process.argv[2] !== 'exec' || !process.argv.includes('forced_login_method="chatgpt"')) process.exit(81);
const prompt = fs.readFileSync(0,'utf8');
const index = process.argv.indexOf('--output-schema');
const schema = JSON.parse(index < 0 ? prompt.split('Return only JSON matching this schema: ').at(-1) : fs.readFileSync(process.argv[index+1], 'utf8'));
const rows = JSON.parse(fs.readFileSync(__dirname+'/replies.json','utf8'));
const row = rows.find(r=>schema.required?.every(k=>Object.hasOwn(r.reply,k)));
if(!row) process.exit(82);
if(row.id === 'plan-shared' && (index < 0 || schema.properties['plan-shared output: shared components'].minItems !== 1)) process.exit(86);
if (row.id === 'plan-change-fit') {
 const facts = JSON.parse(prompt.split('\\n\\nFacts:\\n').at(-1).split('\\n\\nReturn only JSON')[0]);
 fs.writeFileSync(__dirname+'/compared.json',JSON.stringify(facts['earlier approved board']));
}
const images = process.argv.flatMap((arg,i) => arg === '-i' ? [fs.readFileSync(process.argv[i+1])] : []);
if(['code-part','test-part-and-eye-review'].includes(row.id)) fs.writeFileSync(__dirname+(row.id==='code-part'?'/code.json':'/eye.json'),JSON.stringify({prompt,images:images.map(b=>require('node:crypto').createHash('sha256').update(b).digest('hex'))}));
if(row.id === 'code-part' && fs.existsSync(__dirname+'/interrupt')) process.exit(79);
if(row.id === 'review-crops' && (images.length !== 3 || index < 0 || schema.required.length !== 2)) process.exit(83);
if(row.id === 'review-parts-sheet' && images.length < 1) process.exit(84);
if(row.id === 'check-tables-and-pictures' && images.length < 3) process.exit(85);
fs.appendFileSync(__dirname+'/calls',row.id+'\\n');
console.log(JSON.stringify(row.reply));
`,
		{ mode: 0o700 }
	);
}

export function uiProject(root: string) {
	const bin = join(root, 'fake-bin');
	mkdirSync(bin);
	vi.stubEnv('HOME', root).stubEnv('PATH', bin + ':/usr/bin:/bin');
	vi.stubEnv('GIT_ALLOW_PROTOCOL', 'file').stubEnv('GIT_CONFIG_NOSYSTEM', '1');
	vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null').stubEnv('HARNESS_BUILD_MOCK', '0');
	fakeSubscription(bin);
	writeFileSync(
		join(bin, 'tracker'),
		`#!/bin/sh
echo "$@" >> "$HOME/tracker.log"
case "$1" in
show) echo "[testitem] Synthetic checkout"; echo "Latest plan review item: testitem"; echo "Rework feedback: Check header";;
note|alert) echo noted;;
*) exit 92;;
esac
`,
		{ mode: 0o700 }
	);
	git(root, 'init', '-q', '--bare', 'origin.git');
	git(root, 'remote', 'add', 'origin', join(root, 'origin.git'));
	git(root, 'switch', '-q', '-c', 'plan/testitem');
	const read = sample('UIPlanFactory', 'load-and-capture').$actions[
		'filesystem.read-design-manifest:read-design-manifest'
	];
	const manifest = JSON.parse(read.reply.content);
	manifest.sharedLibrary = [{ name: 'PayButton', path: 'src/PayButton.svelte', kind: 'component' }];
	// Keep these board IDs and selectors paired with the fake subscription replies.
	const html =
		'<main><section class="cart-summary">Cart</section><button id="pay-now">Pay now</button></main>';
	manifest.artboards = [
		{ id: 'desktop', name: 'Desktop Checkout', width: 1440, height: 900, html },
		{ id: 'tablet', name: 'Tablet Checkout', width: 834, height: 1194, html },
		{ id: 'phone', name: 'Phone Checkout', width: 390, height: 844, html }
	];
	writeFileSync(join(root, 'manifest.json'), JSON.stringify(manifest));
	const inputs = { pageExists: true, 'earlier approved board': earlierBoard() };
	writeFileSync(join(root, 'inputs.json'), JSON.stringify(inputs));
	mkdirSync(join(root, 'src'));
	writeFileSync(join(root, 'src/Checkout.svelte'), '<main>Cart</main>');
	writeFileSync(
		join(root, 'src/PayButton.svelte'),
		'<script lang="ts">type Props = {paymentLabel: string}; let {paymentLabel}: Props = $props();</script><button>{paymentLabel}</button><!--PRIVATE_SOURCE-->'
	);
	git(root, 'add', 'src', 'manifest.json', 'inputs.json');
	git(root, 'commit', '-q', '-m', 'chore: synthetic design inputs');
}

export async function publicUi(verb: 'plan' | 'build', extra: string[]) {
	const program = new Command().exitOverride();
	const build = new BuildCommand();
	build.registerPlan(program);
	build.register(program);
	const log = vi.spyOn(console, 'log').mockImplementation(() => {});
	try {
		await program.parseAsync(
			[verb, 'ui', 'synthetic', '--item', 'testitem', '--out', resolve(verb), '--json', ...extra],
			{ from: 'user' }
		);
		return JSON.parse(String(log.mock.calls.at(-1)?.[0]));
	} finally {
		log.mockRestore();
	}
}

function cropReply(id: string, reply: Record<string, unknown>) {
	const artboardId = 'desktop';
	if (id === 'select-and-crop') {
		reply['selected DOM elements per main section and shared component'] = {
			'cart-summary': { artboardId, selector: '.cart-summary' },
			PayButton: { artboardId, selector: '#pay-now' }
		};
		reply['union bounding box crops'] = {
			'cart-summary': { artboardId, x: 4, y: 5, width: 160, height: 40 },
			PayButton: { artboardId, x: 10, y: 55, width: 90, height: 30 }
		};
	}
	if (id === 'review-crops') {
		const batchId = 'batch-1';
		reply['vision-checked crops'] = ['cart-summary', 'PayButton'].map((id) => ({
			id,
			artboardId,
			batchId,
			status: 'pass',
			issues: []
		}));
		reply['crop batch verdicts'] = [
			{ batchId, verdict: 'pass', notes: 'Synthetic bounds are within the board.' }
		];
	}
}

function earlierBoard() {
	const manifestPath = 'designs/pages/HubHomePage.json';
	const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
	const artboards = manifest.artboards.map((board: { path: string }) => ({
		...board,
		id: board.path.split('/').pop()?.replace('.html', ''),
		html: readFileSync(board.path, 'utf8')
	}));
	return { ...manifest, manifestPath, artboards };
}
