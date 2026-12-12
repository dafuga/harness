import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { git } from './factoryDesignRepo';
import { publicUi } from './uiPlanProject';

const component = 'src/Checkout.svelte';
const file = 'src/inventory.types.ts';
const declaration = 'export interface Entry { id:string; label:string; amount:number }';
const script = `<script lang="ts">import type { Entry } from './inventory.types';
let { entries = [] }: { entries: Entry[] } = $props();</script>`;
const ref = 'refs/heads/build/testitem';

export function inventory(root: string) {
	writeFileSync(join(root, file), declaration + '\n// PRIVATE_TYPE_SOURCE');
	writeFileSync(join(root, component), script + '<main>Inventory</main>');
	git(root, 'add', file, component);
	git(root, 'commit', '-qm', 'chore: synthetic inventory item contract');
}

function invalidReply(root: string, link = false) {
	const path = join(root, 'fake-bin/replies.json');
	const rows = JSON.parse(readFileSync(path, 'utf8'));
	const reply = rows.find((row: { id: string }) => row.id === 'code-part').reply;
	const code = JSON.parse(reply['ui-part-code']);
	code.files[0].content = link
		? script + '<section data-part="cart-summary"><a href="/tasks">View tasks</a></section>'
		: script +
			'<section data-part="cart-summary">{#each entries as entry (entry.title)}<p>{entry.count}</p>{/each}</section>';
	reply['ui-part-code'] = JSON.stringify(code);
	writeFileSync(path, JSON.stringify(rows));
}

function checkPrompt(root: string) {
	const { prompt } = JSON.parse(readFileSync(join(root, 'fake-bin/code.json'), 'utf8'));
	const facts = JSON.parse(prompt.split('Facts:\n').at(-1).split('\n\nReturn only JSON')[0]);
	const target = facts['target APIs'].find((api: { path: string }) => api.path === component);
	expect(target.typeShapes).toContainEqual({
		name: 'Entry',
		fields: [
			{ name: 'id', type: 'string', optional: false },
			{ name: 'label', type: 'string', optional: false },
			{ name: 'amount', type: 'number', optional: false }
		]
	});
	expect(target.typeImports).toContainEqual({ name: 'Entry', from: './inventory.types' });
	expect(prompt).not.toContain('PRIVATE_TYPE_SOURCE');
}

export async function verifyFieldGuard(
	root: string,
	plan: { path: string; commit: string; sha: string }
) {
	const request = [
		'--input',
		'planPath=' + plan.path,
		'--input',
		'planCommit=' + plan.commit,
		'--input',
		'planSha256=' + plan.sha
	];
	const interrupt = join(root, 'fake-bin/interrupt');
	writeFileSync(interrupt, '');
	const stopped = await publicUi('build', request);
	expect(stopped.stoppedAt).toBe('code-part');
	process.exitCode = 0;
	unlinkSync(interrupt);
	const initial = git(root, 'rev-parse', ref);
	invalidReply(root);
	// The checkout lies about the fields. Only declarations at the pinned plan commit count.
	writeFileSync(join(root, file), 'export interface Entry { title:string; count:number }');
	const result = await publicUi('build', [
		...request,
		'--mode',
		'resume',
		'--out',
		join(root, 'invalid-fields')
	]);
	process.exitCode = 0;
	const failure = result.steps.find((step: { status: string }) => step.status === 'failed');
	expect(failure).toMatchObject({
		stepId: 'test-part-and-eye-review',
		errorCode: 'PART_REVIEW_FAILED'
	});
	expect(failure.error).toContain('entry.title');
	expect(failure.error).toContain('entry.count');
	expect(failure.error).not.toContain('<section');
	expect(
		result.actions.some(
			(a: { action: string }) => a.action === 'git:push-branch' || a.action === 'registry:update'
		)
	).toBe(false);
	expect(existsSync(join(root, 'fake-bin/eye.json'))).toBe(false);
	expect(git(root, 'rev-parse', ref)).toBe(initial);
	expect(git(root, '--git-dir=origin.git', 'rev-parse', ref)).toBe(initial);
	checkPrompt(root);
	await verifyLinkGuard(root, request, initial);
}

async function verifyLinkGuard(root: string, request: string[], initial: string) {
	invalidReply(root, true);
	const path = join(root, 'fake-navigation.json');
	const forged = {
		path: component,
		links: [{ label: 'View tasks', href: '/tasks' }],
		callbacks: [],
		shellControls: []
	};
	writeFileSync(path, JSON.stringify({ navigation: [forged] }));
	const result = await publicUi('build', [
		...request,
		'--inputs',
		path,
		'--mode',
		'resume',
		'--out',
		join(root, 'invalid-links')
	]);
	process.exitCode = 0;
	const failure = result.steps.find((step: { status: string }) => step.status === 'failed');
	expect(failure).toMatchObject({
		stepId: 'test-part-and-eye-review',
		errorCode: 'PART_REVIEW_FAILED',
		error: expect.stringMatching(/navigation/i)
	});
	expect(
		result.actions.some(
			(a: { action: string }) => a.action === 'git:push-branch' || a.action === 'registry:update'
		)
	).toBe(false);
	expect(existsSync(join(root, 'fake-bin/eye.json'))).toBe(false);
	expect(git(root, 'rev-parse', ref)).toBe(initial);
	expect(git(root, '--git-dir=origin.git', 'rev-parse', ref)).toBe(initial);
	const capture = JSON.parse(readFileSync(join(root, 'fake-bin/code.json'), 'utf8'));
	const facts = JSON.parse(
		capture.prompt.split('Facts:\n').at(-1).split('\n\nReturn only JSON')[0]
	);
	expect(facts.navigation).toContainEqual({ ...forged, links: [] });
	expect(capture.prompt).not.toContain('/tasks');
}
