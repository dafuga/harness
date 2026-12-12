import { expect, test } from 'vitest';
import * as guard from '../src/commands/development-tooling/factory-command/factoryRunUiTargetFields';
const path = 'src/Panel.svelte';
const prop = (name: string, type: string) => ({ name, type, optional: false });
const api = {
	path,
	componentName: 'Panel',
	blob: 'a'.repeat(40),
	props: [prop('tiles', 'Entry[]')],
	typeShapes: [{ name: 'Entry', fields: [prop('label', 'string')] }]
};
const script = '<script lang="ts">let {tiles=[]}:{tiles:Entry[]}=$props();</script>';
function failure(content: string, targets: unknown = [api]) {
	try {
		guard.assertUiTargetFields(
			targets,
			JSON.stringify({ files: [{ path, content: script + content }] })
		);
	} catch (error) {
		return error;
	}
	throw Error('Expected refusal');
}
test('only guard-issued candidate errors permit field repair', () => {
	const error = failure('{#each tiles as tile}{tile.title}{/each}');
	expect(error).toMatchObject({ message: expect.stringContaining('tile.title') });
	expect(guard.fieldCandidateReason(error)).toBe('invalid pinned fields');
	expect(
		guard.fieldCandidateReason(failure('{#each tiles as tile}{(tile as any).title}{/each}'))
	).toBe('unsupported pinned field usage');
	expect(guard.fieldCandidateReason(failure('x', [{}]))).toBeUndefined();
	expect(
		guard.fieldCandidateReason(failure('x', [{ ...api, path: 'src/Missing.svelte' }]))
	).toBeUndefined();
	expect(
		guard.fieldCandidateReason(
			Object.assign(Error('Invalid pinned component fields: tile.title.'), {
				code: 'PART_REVIEW_FAILED'
			})
		)
	).toBeUndefined();
});
