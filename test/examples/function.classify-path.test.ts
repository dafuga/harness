import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { classifyPath } from '../../src/utils/development-tooling/classify-path/classifyPath';
import type { PathClass } from '../../src/utils/development-tooling/classify-path/classifyPath.types';

const config = {
	schemaVersion: 1,
	workspaces: [
		{ name: '', root: '.' },
		{ name: 'web', root: 'packages/web' }
	],
	tests: ['test/', 'tests/'],
	global: ['packages/shared/tokens.css'],
	ignored: ['**/*.md', 'specification/features/'],
	references: []
} satisfies Parameters<typeof classifyPath>[1];

function summarize(result: PathClass): PathClass {
	return result;
}

test('protected browser inputs are source, without treating unrelated native files as covered', () => {
	const paths = [
		'deploy/container-browser/protected-chrome-health.py',
		'packages/desktop/ios/App/App/Info.plist',
		'packages/desktop/ios/App/App/Vault/Core/PrivateBrowserOfferSignature.swift'
	];
	const desktop = {
		...config,
		workspaces: [...config.workspaces, { name: 'desktop', root: 'packages/desktop' }]
	};
	for (const path of paths) {
		expect(classifyPath(path, desktop).classification, path).toBe('source');
		const unrelated = path.endsWith('.swift')
			? path.replace(/[^/]+\.swift$/u, 'Other.txt')
			: path.replace(/[^/]+\./u, 'Other.');
		expect(classifyPath(unrelated, desktop).classification, unrelated).toBe('other');
		expect(classifyPath(path, { ...desktop, global: [path] }).classification).toBe('global');
	}
});

test('Classifies paths by workspace and repository rules', () => {
	const plans = [
		'output/factory-runs/xtzw4j/plan-8475494-terra/files/output/build-plans/Home/run-1',
		'.cache/harness/tasks-45C115F5/files/output/build-plans/Tasks/run-1',
		'.cache/harness/5t46ch/terra-201477F5/files/output/build-plans/Projects/run-1'
	];
	const artifacts = [
		'check.json',
		'parts-sheet.png',
		'plan.json',
		'plan.md',
		'plan.txt',
		'run.json'
	];
	const records = [
		'build.json',
		'component-registry.json',
		...plans.flatMap((dir) => artifacts.map((file) => dir + '/' + file))
	];
	for (const path of records) {
		expect(classifyPath(path, config).classification, path).toBe('registry');
	}
	for (const path of [
		'packages/web/src/built/pages/HubTasksPage.svelte',
		'packages/web/src/built/components/shared-primitives/CardFrame.svelte'
	]) {
		expect(classifyPath(path, config).classification, path).toBe('source');
	}
	for (const path of [
		'packages/web/build.json',
		'other/component-registry.json',
		'packages/web/src/built/pages/unknown.txt',
		'output/factory-runs/unknown.json',
		plans[0] + '/script.ts',
		plans[1] + '/extra.json'
	]) {
		expect(classifyPath(path, config).classification, path).toBe('other');
	}
	const inputs = [
		'src/utils/development-tooling/classify-path/classifyPath.ts',
		'packages/web/src/lib/format.ts',
		'test/unit/classify-path.test.ts',
		'packages/shared/tokens.css',
		'harness.completion.json',
		'README.md',
		'specification/units/example.json',
		'specification/bug-classes/missing-import.json',
		'packages/web/src/routes/api/cart/payload.ts',
		'packages/web/src/routes/api/cart/arbitrary.txt'
	];
	const outputs = inputs.map((path) => summarize(classifyPath(path, config)));
	expect(outputs.map((result) => result.classification)).toEqual([
		'source',
		'source',
		'test',
		'global',
		'global',
		'ignored',
		'registry',
		'registry',
		'source',
		'other'
	]);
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
