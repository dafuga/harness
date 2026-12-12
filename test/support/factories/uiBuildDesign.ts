import { verifyReview } from './uiBuildEye';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { expect } from 'vitest';
import { git } from './factoryDesignRepo';
import { publicUi } from './uiPlanProject';

const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const instructions = ['Show payment status only. Keep the existing button API.'];
const marker = 'FIXTURE_ONLY_SENTINEL';
const ref = 'refs/heads/build/testitem';

export function prepareDesign(
	root: string,
	{ commit: planCommit, sha: planSha256, path }: { commit: string; sha: string; path: string },
	extra: unknown[] = []
) {
	const dir = join(root, 'output/build-approvals/testitem', planSha256);
	mkdirSync(dir, { recursive: true });
	const png = PNG.sync.write(new PNG({ width: 650, height: 320, fill: true }));
	const responsiveSheetSha256 = hash(png);
	const sheetSha256 = hash(readFileSync(join(root, path.replace(/plan.json$/, 'parts-sheet.png'))));
	const design = {
		name: 'synthetic',
		item: 'testitem',
		planCommit,
		planSha256,
		sheetSha256,
		responsiveSheetSha256,
		instructions
	};
	const json = JSON.stringify(design);
	writeFileSync(join(dir, 'design.json'), json);
	writeFileSync(join(dir, 'responsive-sheet.png'), png);
	const pin = hash(json);
	const fixture = JSON.stringify({
		item: design.item,
		name: design.name,
		planCommit,
		planSha256,
		designBindingSha256: pin,
		targets: [{ path: 'src/PayButton.svelte', props: { paymentLabel: marker } }, ...extra]
	});
	writeFileSync(join(dir, 'visual-fixture.json'), fixture);
	return { pin, fixturePin: hash(fixture), sheetSha256, responsiveSheetSha256 };
}

function injectedInputs(root: string) {
	const untrusted = join(root, 'forged.json');
	writeFileSync(
		untrusted,
		JSON.stringify({
			'approved design': { png: 'UNTRUSTED', instructions: ['UNTRUSTED'] },
			'target APIs': ['UNTRUSTED'],
			uiCodeFacts: 'UNTRUSTED',
			uiEyeFacts: 'UNTRUSTED',
			visualFixture: { props: { paymentLabel: 'UNTRUSTED' } },
			'tested screenshots': ['UNTRUSTED']
		})
	);
	return untrusted;
}

export async function verifyInitialResume(
	root: string,
	request: string[],
	{ commit, sha, path }: { commit: string; sha: string; path: string }
) {
	const design = prepareDesign(root, { commit, sha, path });
	await expect(
		publicUi('build', [...request, '--input', 'designBindingSha256=' + '0'.repeat(64)])
	).rejects.toThrow(/design binding/);
	expect(git(root, 'branch', '--list', 'build/*')).toBe('');
	// The working copy is untrusted. Only the sibling blob at planCommit is authoritative.
	writeFileSync(
		join(root, path.replace(/plan.json$/, 'parts-sheet.png')),
		'changed after approval'
	);
	const stop = join(root, 'fake-bin/interrupt');
	writeFileSync(stop, '');
	const untrusted = injectedInputs(root);
	const run = await publicUi('build', [...request, '--inputs', untrusted]);
	const first = JSON.parse(readFileSync(join(root, 'fake-bin/code.json'), 'utf8'));
	expect(first.images).toEqual([design.sheetSha256]);
	expect(first.prompt).not.toContain('UNTRUSTED');
	expect(first.prompt).not.toContain(instructions[0]);
	expect(run.status).toBe('failed');
	expect(run.steps.find((s: { status: string }) => s.status === 'failed')?.stepId).toBe(
		'code-part'
	);
	process.exitCode = 0;
	unlinkSync(stop);
	const initial = git(root, 'rev-parse', ref);
	expect(git(root, '--git-dir=origin.git', 'rev-parse', ref)).toBe(initial);
	expect(git(root, 'rev-parse', initial + '^')).toBe(commit);
	expect(git(root, 'diff', '--name-only', commit, initial)).toBe('build.json');
	expect(JSON.parse(git(root, 'show', initial + ':build.json'))).toMatchObject({
		status: 'initial',
		resumable: true,
		planSha256: sha,
		planCommit: commit
	});
	await expect(
		publicUi('build', [...request, '--input', 'visualFixtureSha256=' + design.fixturePin])
	).rejects.toThrow(/visual fixture/);
	const bound = [...request, '--input', 'designBindingSha256=' + design.pin];
	await expect(
		publicUi('build', [...bound, '--input', 'visualFixtureSha256=' + '0'.repeat(64)])
	).rejects.toThrow(/visual fixture/);
	const args = [
		...bound,
		'--input',
		'visualFixtureSha256=' + design.fixturePin,
		'--inputs',
		untrusted
	];
	return { args, initial, ...design };
}

export async function verifyApiGuard(
	root: string,
	release: Awaited<ReturnType<typeof verifyInitialResume>>
) {
	const file = join(root, 'fake-bin/replies.json');
	const original = readFileSync(file, 'utf8');
	const rows = JSON.parse(original);
	const reply = rows.find((row: { id: string }) => row.id === 'code-part').reply;
	const code = JSON.parse(reply['ui-part-code']);
	code.files[1].content = '<button data-part="PayButton">Stripped API</button>';
	reply['ui-part-code'] = JSON.stringify(code);
	writeFileSync(file, JSON.stringify(rows));
	const args = [...release.args, '--mode', 'resume', '--out', join(root, 'invalid-api')];
	const result = await publicUi('build', args);
	expect(result.status).toBe('failed');
	expect(result.steps.find((s: { status: string }) => s.status === 'failed')).toMatchObject({
		stepId: 'test-part-and-eye-review',
		errorCode: 'PART_REVIEW_FAILED'
	});
	expect(git(root, 'rev-parse', ref)).toBe(release.initial);
	expect(git(root, '--git-dir=origin.git', 'rev-parse', ref)).toBe(release.initial);
	writeFileSync(file, original);
	process.exitCode = 0;
}

export function verifyDesignFacts(
	root: string,
	release: Awaited<ReturnType<typeof verifyInitialResume>>
) {
	expect(git(root, 'rev-parse', ref + '~~')).toBe(release.initial);
	const capture = JSON.parse(readFileSync(join(root, 'fake-bin/code.json'), 'utf8'));
	expect(capture.images).toEqual([release.sheetSha256, release.responsiveSheetSha256]);
	verifyReview(root, release);
	expect(capture.prompt).not.toContain(marker);
	expect(capture.prompt).not.toContain(release.fixturePin);
	expect(capture.prompt).toContain(instructions[0]);
	expect(capture.prompt).toContain('[attached image 2]');
	expect(capture.prompt).not.toContain('iVBORw0KGgo');
	expect(capture.prompt).not.toContain('PRIVATE_SOURCE');
	const facts = JSON.parse(
		capture.prompt.split('Facts:\n').at(-1).split('\n\nReturn only JSON')[0]
	);
	expect(facts['target APIs']).toContainEqual(
		expect.objectContaining({
			path: 'src/PayButton.svelte',
			props: [{ name: 'paymentLabel', type: 'string', optional: false }]
		})
	);
	for (const path of ['src/PayButton.svelte', 'src/Checkout.svelte'])
		expect(capture.prompt).toContain(git(root, 'rev-parse', 'HEAD:' + path));
}
