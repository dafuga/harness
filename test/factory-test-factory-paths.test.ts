import { expect, test } from 'vitest';
import { executeRunBaselineCompare } from '../output/built-factories/TestFactory/steps/run-baseline-compare/run-baseline-compare';

async function compare(targetOutputs: unknown, baselineOutput: unknown) {
	const read: unknown[] = [];
	const result = executeRunBaselineCompare(
		{ targetOutputs, baselineOutput },
		{
			'read-target-files': async (_action, request) => {
				read.push(request.path);
				return { content: '{"ok":true}' };
			},
			'run-baseline-command': async () => ({ ok: true, stdout: '' })
		}
	);
	return { result: await result.catch((error: { code: string }) => error.code), read };
}

test.each(['/etc/hosts', 'C:\\keys.json', '../out.json', 'a/../../b.json', { path: '..' }])(
	'the baseline comparison reads nothing when a path leaves the folder: %j',
	async (bad) => {
		const refused = { result: 'CONTRACT_VALIDATION_FAILED', read: [] };
		expect(await compare(bad, 'artifacts/base.json')).toEqual(refused);
		expect(await compare('artifacts/out.json', bad)).toEqual(refused);
	}
);

test('a later invalid path prevents all reads on either side', async () => {
	const paths = ['artifacts/valid.json', '../outside.json'];
	const refused = { result: 'CONTRACT_VALIDATION_FAILED', read: [] };
	expect(await compare(paths, 'artifacts/base.json')).toEqual(refused);
	expect(await compare('artifacts/out.json', paths)).toEqual(refused);
});

test('relative paths are still read and compared', async () => {
	expect(await compare('artifacts/out.json', './artifacts/base.json')).toEqual({
		result: { baselineDiff: { skipped: false, differences: [] }, baselinePassed: true },
		read: ['artifacts/out.json', './artifacts/base.json']
	});
});
