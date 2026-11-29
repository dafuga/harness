import type { Changes, Manifest } from './function.impact-seeds.test.types';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { impactSeeds } from '../../src/services/reports-media/impact-service/impactSeeds';
import type { Sides } from '../../src/services/reports-media/impact-service/impactSeeds.types';
import type { ImpactSeeds } from '../../src/utils/reports-media/impactSeeds';
import {
	defaultVerifyConfig,
	verifyConfigFile
} from '../../src/core/verification-evidence/verifyTypes';

const UNIT = 'function.impact-seeds';
const OWNED = 'src/services/reports-media/impact-service/impactSeeds.ts';
const LEGACY = 'src/utils/impactSeeds.ts';
const COMPANION = 'packages/hub/src/routes/api/tracker-overview/trackerOverviewInput.ts';
const UNIT_FILE = 'specification/units/function.impact-seeds.json';
const REGISTRY = 'harness.units.json';

const CONFIG: Sides['base']['config'] = {
	schemaVersion: 1,
	workspaces: [{ name: '', root: '.' }],
	tests: ['test/', 'tests/'],
	global: ['package.json', REGISTRY],
	ignored: ['**/*.md', 'specification/features/', 'specification/loops/', '.gitignore'],
	references: []
};

const MIXED: Changes = [
	{ path: OWNED, status: 'modified' },
	{ path: COMPANION, status: 'modified' },
	{ path: 'README.md', status: 'modified' },
	{ path: 'package.json', status: 'modified' },
	{ path: 'notes/plan.txt', status: 'added' }
];
const IGNORED: Changes = [{ path: 'README.md', status: 'modified' }];
const MANIFEST_CHANGE: Changes = [
	{ path: UNIT_FILE, status: 'modified' },
	{ path: LEGACY, status: 'removed' }
];

function side(manifests: Manifest[]): Sides['base'] {
	return {
		revision: 'fixture',
		config: CONFIG,
		entries: [],
		manifests,
		scenarios: [],
		graph: { nodes: [], edges: [], uncertain: [] }
	} as unknown as Sides['base'];
}

function sidesFor(headSource: string[], baseSource: string[]): Sides {
	const unit = (source: string[]): Manifest => ({ id: UNIT, status: 'active', owns: { source } });
	return { base: side([unit(baseSource)]), head: side([unit(headSource)]) };
}

function summarise(result: ImpactSeeds) {
	return {
		changed: result.changed.map(({ path, status, classification, unit }) => ({
			path,
			status,
			classification,
			unit: unit ?? null
		})),
		seeds: result.seeds,
		direct: [...result.direct],
		expansions: result.expansions
	};
}

test('Classifies changed paths into seeds and expansions', () => {
	const sides = sidesFor([OWNED, COMPANION], [LEGACY]);
	const mixed = impactSeeds(MIXED, sides);
	const ignoredOnly = impactSeeds(IGNORED, sides);

	expect(mixed.changed, 'registered companion files count as source').toContainEqual({
		path: COMPANION,
		status: 'modified',
		classification: 'source',
		unit: UNIT
	});
	expect(mixed.seeds).toEqual([
		`file:${OWNED}`,
		`file:${COMPANION}`,
		'file:package.json',
		'file:notes/plan.txt'
	]);
	expect([...mixed.direct]).toEqual([UNIT]);
	expect(mixed.expansions).toEqual([
		{ node: 'file:package.json', reason: 'global-change', detail: 'package.json' },
		{ node: 'file:notes/plan.txt', reason: 'unclassified-change', detail: 'notes/plan.txt' }
	]);
	expect(ignoredOnly.seeds).toEqual([]);
	expect(ignoredOnly.expansions).toEqual([]);
	expect(ignoredOnly.changed).toMatchObject([{ path: 'README.md', classification: 'ignored' }]);

	const registryChange: Changes = [{ path: REGISTRY, status: 'modified' }];
	const before = { from: LEGACY, specifier: '$shared/old', to: 'src/old.ts', reason: 'fixture' };
	const after = { from: OWNED, specifier: '$shared/new', to: 'src/new.ts', reason: 'fixture' };
	const base = { ...sides.base, config: { ...CONFIG, references: [before] } };
	const head = { ...sides.head, config: { ...CONFIG, references: [after] } };
	const referenceOnly = impactSeeds(registryChange, { base, head });
	expect(referenceOnly.expansions, 'reference-only registry edits stay selective').toEqual([]);
	expect(referenceOnly.seeds).toEqual([`file:${REGISTRY}`, `file:${LEGACY}`, `file:${OWNED}`]);
	expect([...referenceOnly.direct]).toEqual([UNIT]);
	const global = { ...head, config: { ...head.config, ignored: [] } };
	expect(impactSeeds(registryChange, { base, head: global }).expansions).toEqual([
		{ node: `file:${REGISTRY}`, reason: 'global-change', detail: REGISTRY }
	]);

	recordExampleCases(
		{
			unitId: 'function.impact-seeds',
			symbol: 'impactSeeds',
			state: 'classifies-changed-paths-into-seeds-and-expansions',
			evidence: 'examples-cases',
			file: 'classifies-changed-paths-into-seeds-and-expansions.json'
		},
		[
			{
				name: 'source, global, unclassified and ignored changes',
				input: { changes: MIXED, sides },
				output: summarise(mixed)
			},
			{
				name: 'ignored markdown adds no seeds or expansions',
				input: { changes: IGNORED, sides },
				output: summarise(ignoredOnly)
			},
			{
				name: 'reference-only registry edits seed both importers',
				input: { changes: registryChange, sides: { base, head } },
				output: summarise(referenceOnly)
			}
		]
	);
});

test('Changed unit manifest seeds its unit and owned files', () => {
	const sides = sidesFor([LEGACY], [LEGACY]);
	const result = impactSeeds(MANIFEST_CHANGE, sides);

	expect(result.seeds).toEqual([
		`unit:${UNIT}`,
		`file:${LEGACY}`,
		`file:${LEGACY}`,
		`file:${LEGACY}`
	]);
	expect([...result.direct]).toEqual([UNIT]);
	expect(result.changed).toMatchObject([{ unit: UNIT }, { unit: UNIT }]);

	recordExampleCases(
		{
			unitId: 'function.impact-seeds',
			symbol: 'impactSeeds',
			state: 'changed-unit-manifest-seeds-its-unit-and-owned-files',
			evidence: 'examples-cases',
			file: 'changed-unit-manifest-seeds-its-unit-and-owned-files.json'
		},
		[
			{
				name: 'manifest change and removed owned file on both sides',
				input: { changes: MANIFEST_CHANGE, sides },
				output: summarise(result)
			}
		]
	);
});

test('Check recipe changes seed only their registered test files', () => {
	const registered = 'test/example.test.ts';
	const graph = {
		nodes: [{ id: `file:${registered}`, kind: 'test' as const }],
		edges: [],
		uncertain: []
	};
	const current = { ...side([]), graph };
	const base = { ...current, verificationConfig: JSON.stringify(defaultVerifyConfig) };
	const changes: Changes = [{ path: verifyConfigFile, status: 'modified' }];
	const config = {
		...defaultVerifyConfig,
		checks: [{ path: registered, command: 'bun x vitest run {target} --config custom.ts' }]
	};
	const select = (verificationConfig: string) =>
		impactSeeds(changes, { base, head: { ...current, verificationConfig } });
	const recipes = select(JSON.stringify(config));
	expect(recipes.expansions).toEqual([]);
	expect(recipes.seeds).toEqual([`file:${verifyConfigFile}`, `file:${registered}`]);
	expect(
		select(JSON.stringify({ ...config, setup: [{ command: 'bun install' }] })).expansions
	).toMatchObject([{ node: `file:${verifyConfigFile}`, reason: 'global-change' }]);
	expect(
		select(JSON.stringify({ ...config, checks: [{ path: 'missing.test.ts', command: 'vitest' }] }))
			.expansions
	).toMatchObject([{ node: `file:${verifyConfigFile}`, reason: 'global-change' }]);
});
