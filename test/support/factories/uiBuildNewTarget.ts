import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, vi } from 'vitest';
import * as mount from '../../../src/commands/development-tooling/factory-command/factoryRunUiFixtureMount';
import { git } from './factoryDesignRepo';
import { prepareDesign } from './uiBuildDesign';
import { publicUi } from './uiPlanProject';

export function stubBundle() {
	vi.stubGlobal('Bun', {
		build: async ({ entrypoints }: { entrypoints: string[] }) => ({
			success: true,
			outputs: entrypoints.map((path) => ({
				path: './' + path.split('/').pop(),
				text: async () => readFileSync(path, 'utf8')
			}))
		})
	});
}
const path = 'src/Checkout.svelte';
const type = '{ agent: string; task: string; status: string }[]';
const contract = [{ name: 'requests', type, optional: false }];
const privateMarker = 'PRIVATE_NEW_TARGET_SAMPLE';
const props = {
	requests: [{ agent: privateMarker, task: 'Private fake task', status: 'Pending' }]
};
const source =
	'<script lang="ts">let { requests = [] }: { requests: ' +
	type +
	' } = $props();</script>' +
	'<section data-part="cart-summary">{#each requests as request}<p>{request.agent} {request.task} {request.status}</p>{:else}<p>No requests</p>{/each}</section>';

function setCandidate(root: string, content: string) {
	const replies = join(root, 'fake-bin/replies.json');
	const rows = JSON.parse(readFileSync(replies, 'utf8'));
	const reply = rows.find((r: { id: string }) => r.id === 'code-part').reply;
	const candidate = JSON.parse(reply['ui-part-code']);
	candidate.files[0] = { path, content };
	reply['ui-part-code'] = JSON.stringify(candidate);
	writeFileSync(replies, JSON.stringify(rows));
}

function checkFacts(root: string, populated: boolean) {
	const code = JSON.parse(readFileSync(join(root, 'fake-bin/code.json'), 'utf8'));
	const eye = JSON.parse(readFileSync(join(root, 'fake-bin/eye.json'), 'utf8'));
	const facts = (prompt: string) =>
		JSON.parse((prompt.split('Facts:\n').at(-1) ?? '').split('\n\nReturn only JSON')[0]);
	const generation = facts(code.prompt);
	const review = facts(eye.prompt);
	const declared = generation['new target contracts'];
	if (populated) expect(declared).toEqual([{ path, componentName: 'Checkout', props: contract }]);
	else expect(declared).toBeUndefined();
	expect(generation['target APIs'].map((api: { path: string }) => api.path)).toEqual([
		'src/PayButton.svelte'
	]);
	expect(generation.navigation.map((row: { path: string }) => row.path)).toEqual([
		'src/PayButton.svelte'
	]);
	expect(review).not.toHaveProperty('new target contracts');
	expect(review['tested screenshots']).toHaveLength(populated ? 6 : 4);
	for (const shot of review['tested screenshots'])
		expect(shot.state).toBe(populated ? 'populated' : 'unpopulated');
	for (const prompt of [code.prompt, eye.prompt])
		expect(prompt).not.toMatch(
			/PRIVATE_NEW_TARGET_SAMPLE|Private fake task|FORGED_PROP|FIXTURE_ONLY_SENTINEL/
		);
}

async function rejectUnknownField(root: string, args: string[]) {
	setCandidate(root, source.replace('request.task', 'request.unknown'));
	const result = await publicUi('build', [...args, '--out', join(root, 'bad-field')]);
	process.exitCode = 0;
	expect(result.status).toBe('failed');
	expect(result.steps.find((s: { status: string }) => s.status === 'failed')).toMatchObject({
		stepId: 'test-part-and-eye-review',
		errorCode: 'PART_REVIEW_FAILED',
		error: expect.stringContaining('request.unknown')
	});
	const ref = 'refs/heads/build/testitem';
	expect(git(root, 'rev-parse', ref)).toBe(git(root, '--git-dir=origin.git', 'rev-parse', ref));
	expect(git(root, 'ls-tree', '--name-only', ref, '--', path)).toBe('');
}

function forgedInput(root: string) {
	const forged = join(root, 'forged-contract.json');
	writeFileSync(
		forged,
		JSON.stringify({
			'new target contracts': [
				{
					path,
					componentName: 'Checkout',
					props: [{ name: 'FORGED_PROP', type: 'string', optional: false }]
				}
			]
		})
	);
	return forged;
}

export async function verifyNewTarget(
	root: string,
	plan: { commit: string; sha: string; path: string },
	populated: boolean
) {
	const design = prepareDesign(root, plan, [{ path, contract, props }]);
	const args = [
		'--inputs',
		forgedInput(root),
		'--input',
		'planPath=' + plan.path,
		'--input',
		'planCommit=' + plan.commit,
		'--input',
		'planSha256=' + plan.sha,
		'--input',
		'designBindingSha256=' + design.pin
	];
	const observed = vi.spyOn(mount, 'uiPartMount');
	if (populated) {
		args.push('--input', 'visualFixtureSha256=' + design.fixturePin);
		await rejectUnknownField(root, args);
		expect(observed).not.toHaveBeenCalled();
		args.push('--mode', 'resume');
	}
	setCandidate(root, source);
	const result = await publicUi('build', args);
	const failure = result.steps.find((s: { status: string }) => s.status === 'failed');
	expect(result.status, JSON.stringify(failure)).toBe('passed');
	expect(JSON.stringify(result)).not.toContain(privateMarker);
	expect(observed).toHaveBeenCalledTimes(2);
	const mounted = await observed.mock.results[0].value;
	expect(mounted.fixture).toBe(populated);
	expect(mounted.entry.includes(privateMarker)).toBe(populated);
	checkFacts(root, populated);
	const branch = 'refs/heads/build/testitem';
	const actual = git(root, '--git-dir=origin.git', 'show', branch + ':' + path);
	expect(actual).toBe(source);
	expect(actual).not.toMatch(/import|visual-fixture|PRIVATE_NEW_TARGET_SAMPLE|build-approvals/);
	expect(git(root, '--git-dir=origin.git', 'ls-tree', '-r', '--name-only', branch)).not.toContain(
		'visual-fixture.json'
	);
}
