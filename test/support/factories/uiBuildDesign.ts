import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { expect } from 'vitest';
import { git } from './factoryDesignRepo';
import { publicUi } from './uiPlanProject';

const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const instructions = ['Show payment status only. Keep the existing button API.'];
const ref = 'refs/heads/build/testitem';

function prepareDesign(root: string, planCommit: string, planSha256: string, path: string) {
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
	return { pin: hash(json), sheetSha256, responsiveSheetSha256 };
}

export async function verifyInitialResume(
	root: string,
	request: string[],
	commit: string,
	sha: string,
	path: string
) {
	const design = prepareDesign(root, commit, sha, path);
	const stop = join(root, 'fake-bin/interrupt');
	writeFileSync(stop, '');
	const run = await publicUi('build', request);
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
	const args = [...request, '--input', 'designBindingSha256=' + design.pin];
	return { args, initial, ...design };
}

export function verifyDesignFacts(
	root: string,
	release: Awaited<ReturnType<typeof verifyInitialResume>>
) {
	expect(git(root, 'rev-parse', ref + '~~')).toBe(release.initial);
	const capture = JSON.parse(readFileSync(join(root, 'fake-bin/code.json'), 'utf8'));
	expect(capture.images).toEqual([release.sheetSha256, release.responsiveSheetSha256]);
	expect(capture.prompt).toContain(instructions[0]);
	expect(capture.prompt).toContain('[attached image 2]');
	expect(capture.prompt).not.toContain('iVBORw0KGgo');
	expect(capture.prompt).toContain('target APIs');
	for (const path of ['src/PayButton.svelte', 'src/Checkout.svelte'])
		expect(capture.prompt).toContain(git(root, 'rev-parse', 'HEAD:' + path));
}
