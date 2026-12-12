import { expect, test } from 'vitest';
import * as guard from '../src/commands/development-tooling/factory-command/moduleUnitTestFactory';

const path = 'src/Tile.svelte';
const row = {
	part: 'card',
	path,
	target: path,
	componentName: 'Tile',
	content: 'Tile',
	sharedDependencies: [],
	planSha256: 'a'.repeat(64)
};
const other = { ...row, part: 'other', path: 'src/Other.svelte', target: 'src/Other.svelte' };
function inputs(content: string) {
	return {
		'prepared-targets': [row, other],
		'judge-rows': [row, other].map((r) => ({ ...r, status: 'pending-review' })),
		'ui-part-code': JSON.stringify({
			files: [
				{ path, content },
				{ path: other.path, content: '<p data-part="other">Other</p>' }
			]
		})
	};
}
async function refusal(data: Record<string, unknown>) {
	try {
		await guard.runModuleUnitTestFactory({ factory: 'ModuleUnitTestFactory', inputs: data }, [
			'mock'
		]);
	} catch (error) {
		return error;
	}
	throw Error('Expected refusal');
}
test.each([
	['<div>', 'COMPILE_FAILED'],
	['<p data-part={name}>Card</p>', 'INVALID_MARKER'],
	['<p>Card</p>', 'MISSING_MARKER'],
	['<p data-part="card"></p><p data-part="card"></p>', 'DUPLICATE_MARKER'],
	['<p data-part="other">Card</p>', 'WRONG_PLACEMENT']
])('only compiler and marker guard provenance permits %s', async (content, reason) => {
	const error = await refusal(inputs(content));
	expect(error).toMatchObject({ code: 'MODULE_UNIT_TESTS_FAILED', reason });
	expect(guard.moduleCandidateReason(error)).toBe(reason);
	expect(
		guard.moduleCandidateReason(
			Object.assign(Error(String(error)), { code: 'MODULE_UNIT_TESTS_FAILED', reason })
		)
	).toBeUndefined();
});
test.each([
	{ 'judge-rows': [] },
	{ 'ui-part-code': '{' },
	{ 'ui-part-code': '{}' },
	{ 'ui-part-code': JSON.stringify({ files: [{ path: 'src/Extra.svelte', content: '<div>' }] }) }
])('trust or shape failures cannot unlock repair %#', async (patch) => {
	expect(
		guard.moduleCandidateReason(await refusal({ ...inputs('<div>'), ...patch }))
	).toBeUndefined();
});
