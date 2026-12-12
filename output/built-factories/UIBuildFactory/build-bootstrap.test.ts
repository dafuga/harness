import { expect, test, vi } from 'vitest';
import { executeValidateBuildRequest as validate } from './steps/validate-build-request/validate-build-request';
import { executeWriteInitialReceipt as initialize } from './steps/write-initial-receipt/write-initial-receipt';
import { executeFinishBuild as finish } from './steps/finish-build/finish-build';

const input = {
	name: 'Widget',
	item: 'b123',
	from: 'e'.repeat(40),
	target: 'component',
	concurrency: 1,
	parts: ['base', 'widget'],
	mock: false,
	mode: 'create'
};
const branch = 'build/b123';
const initial = {
	...input,
	branch,
	requestedBranch: branch,
	file: 'build.json',
	status: 'initial',
	resumable: true
};
const progress = {
	commit: 'd'.repeat(40),
	...initial,
	status: 'running',
	landedParts: ['base'],
	remainingParts: ['widget']
};
const tracker = { 'tracker-item': '[b123] UI ticket' };
const commit = 'a'.repeat(40);
const git = async (_: string, req: Record<string, unknown>) => ({
	ok: true,
	branch,
	commit,
	receipt: req.receipt
});
const missing = vi.fn(async () => {
	throw Object.assign(Error('Missing build.json'), { code: 'RECEIPT_NOT_FOUND' });
});

test('fresh create never reads an imaginary receipt and sends actual bytes for verified persistence', async () => {
	const validated = await validate(input, { receipt: missing });
	expect(missing).not.toHaveBeenCalled();
	const push = vi.fn(git);
	const result = await initialize({ ...validated, ...tracker }, { git: push });
	expect(push).toHaveBeenCalledWith('push-branch', {
		branch,
		remote: 'origin',
		receipt: expect.objectContaining(initial)
	});
	expect(result['initial-receipt']).toMatchObject({ ...initial, commit, pushed: true });
});
test('resume requires a real receipt and preserves existing progress without another push', async () => {
	const resume = { ...input, mode: 'resume' };
	await expect(validate(resume, { receipt: missing })).rejects.toMatchObject({
		code: 'RECEIPT_NOT_FOUND'
	});
	const read = vi.fn(async () => ({ ok: true, receipt: progress }));
	const validated = await validate(resume, { receipt: read });
	expect(read).toHaveBeenCalledWith('read', expect.objectContaining({ item: 'b123', branch }));
	const push = vi.fn(git);
	expect(await initialize({ ...validated, ...tracker }, { git: push })).toEqual({
		'initial-receipt': progress
	});
	expect(push).not.toHaveBeenCalled();
});
test.each([
	{ commit: undefined },
	{ commit: 'HEAD' },
	{ branch: 'build/other' },
	{ from: 'other' },
	{ name: 'Other' },
	{ target: 'page' },
	{ parts: ['widget'] },
	{ mock: true },
	{ status: 'completed' },
	{ status: 'cancelled' },
	{ budgetExceeded: true },
	{ resumable: false }
])('refuses mismatched or blocked resume %o', async (patch) => {
	await expect(
		validate(
			{ ...input, mode: 'continue' },
			{ receipt: async () => ({ ok: true, receipt: { ...progress, ...patch } }) }
		)
	).rejects.toThrow();
});
test('a similarly named tracker item or bare git success cannot authorize first build', async () => {
	const validated = await validate(input, { receipt: missing });
	const push = vi.fn(async () => ({ ok: true, branch }));
	await expect(
		initialize({ ...validated, 'tracker-item': '[b1234] other' }, { git: push })
	).rejects.toMatchObject({ code: 'TRACKER_ITEM_NOT_FOUND' });
	expect(push).not.toHaveBeenCalled();
	await expect(initialize({ ...validated, ...tracker }, { git: push })).rejects.toMatchObject({
		code: 'BUILD_CANCELLED'
	});
});
const paths = ['packages/reports/src/Widget.svelte'];
const landed = { branch, commit: 'b'.repeat(40), target: paths[0], paths, parts: input.parts };
const final = {
	'prepared-targets': paths,
	'initial-receipt': initial,
	'landed-parts': landed,
	'test-factory-result': { passed: true }
};
test('final receipt follows the wave commit and a verified push', async () => {
	const push = vi.fn(git);
	const result = await finish(final, { git: push });
	expect(push).toHaveBeenCalledWith('push-branch', {
		branch,
		remote: 'origin',
		expectedCommit: landed.commit,
		receipt: expect.objectContaining({
			status: 'completed',
			target: input.target,
			paths,
			waveCommit: landed.commit,
			resumable: false,
			testFactoryPassed: true
		})
	});
	expect(result.receipt).toMatchObject({ commit, status: 'completed', pushed: true });
	await expect(finish(final, { git: async () => ({ ok: true, branch }) })).rejects.toThrow();
});
test.each([{ branch: 'build/other' }, { remote: 'other' }, { commit: undefined }])(
	'no finish on unrelated wave %o',
	async (patch) => {
		const push = vi.fn(git);
		await expect(
			finish({ ...final, 'landed-parts': { ...landed, ...patch } }, { git: push })
		).rejects.toThrow();
		expect(push).not.toHaveBeenCalled();
	}
);

test('refuses mismatched prepared paths and refuses to mark a partial wave complete', async () => {
	const push = vi.fn(git);
	const other = 'src/Other.svelte';
	await expect(
		finish(
			{ ...final, 'landed-parts': { ...landed, target: other, paths: [other] } },
			{ git: push }
		)
	).rejects.toThrow();
	await expect(
		finish({ ...final, 'landed-parts': { ...landed, parts: ['widget'] } }, { git: push })
	).rejects.toThrow();
	expect(push).not.toHaveBeenCalled();
});
test('a resumed last wave accounts for previously landed parts without rebuilding them', async () => {
	const result = await finish(
		{ ...final, 'initial-receipt': progress, 'landed-parts': { ...landed, parts: ['widget'] } },
		{ git }
	);
	expect(result.receipt).toMatchObject({
		parts: input.parts,
		status: 'completed',
		resumable: false
	});
});
test('resume cannot rely on shorthand or missing source identity', async () => {
	const receipt = vi.fn(async () => ({ ok: true, receipt: progress }));
	await expect(validate({ ...input, from: 'main' }, { receipt })).rejects.toThrow();
	expect(receipt).not.toHaveBeenCalled();
});
