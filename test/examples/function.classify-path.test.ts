import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { classifyPath } from '../../src/utils/development-tooling/classify-path/classifyPath';
import type { PathClass } from '../../src/utils/development-tooling/classify-path/classifyPath.types';

const config = {
	schemaVersion: 1,
	workspaces: [
		{ name: '', root: '.' },
		{ name: 'web', root: 'packages/web' },
		{ name: 'hub', root: 'packages/hub' }
	],
	tests: ['test/', 'tests/'],
	global: ['packages/shared/tokens.css'],
	ignored: ['**/*.md', 'specification/features/'],
	references: []
} satisfies Parameters<typeof classifyPath>[1];

function summarize(result: PathClass): PathClass {
	return result;
}

test('Classifies paths by workspace and repository rules', () => {
	const homeHelpers = ['homePolicy.ts', 'homeStore.ts'].map(
		(file) => `packages/hub/src/routes/api/hub-home/${file}`
	);
	const inputs = [
		'src/utils/development-tooling/classify-path/classifyPath.ts',
		'packages/web/src/lib/format.ts',
		'test/unit/classify-path.test.ts',
		'packages/shared/tokens.css',
		'README.md',
		'specification/units/example.json',
		'specification/bug-classes/missing-import.json',
		'packages/web/src/routes/api/cart/payload.ts',
		'packages/web/src/routes/api/cart/arbitrary.txt',
		...homeHelpers
	];
	const outputs = inputs.map((path) => summarize(classifyPath(path, config)));
	expect(outputs.map((result) => result.classification)).toEqual([
		'source',
		'source',
		'test',
		'global',
		'ignored',
		'registry',
		'registry',
		'source',
		'other',
		'source',
		'source'
	]);
	expect(outputs.slice(-homeHelpers.length)).toEqual(
		homeHelpers.map((path) => ({
			classification: 'source',
			workspace: 'hub',
			workspaceRoot: 'packages/hub',
			relative: path.slice('packages/hub/'.length)
		}))
	);
	const cases = inputs.map((path, index) => ({
		name: path,
		input: { path, config },
		output: outputs[index]
	}));
	recordExampleCases(
		{
			unitId: 'function.classify-path',
			symbol: 'classifyPath',
			state: 'classifies-paths-by-workspace-and-repository-rules',
			evidence: 'examples-cases',
			file: 'classifies-paths-by-workspace-and-repository-rules.json'
		},
		cases
	);
});
