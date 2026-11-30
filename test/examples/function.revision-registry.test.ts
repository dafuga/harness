import { test } from 'vitest';
import { type ComponentManifest, scenarioManifestSchema } from '../../src/core/unitTypes';
import { emittedKey } from '../../src/utils/development-tooling/emittedSizes';
import type { BudgetBaseline } from '../../src/utils/verification-evidence/budgetFindings';
import { revisionRegistry } from '../../src/utils/verification-evidence/revision-registry/revisionRegistry';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const manifest = (id: string, over: Record<string, unknown> = {}) =>
	({
		id,
		kind: 'service',
		status: 'active',
		title: `${id} title`,
		responsibility: `Does ${id}`,
		dependencies: [],
		scenarios: [],
		owns: { source: [`src/${id}.ts`], symbols: [] },
		contract: { inputs: [], outputs: [], errors: [] },
		runtime: { kind: 'module', targets: [] },
		budgets: {},
		...over
	}) as unknown as ComponentManifest;

const scenario = (id: string, units: string[]) =>
	scenarioManifestSchema.parse({
		schemaVersion: 1,
		id,
		title: id,
		kind: 'ui',
		units,
		states: [{ id: 'main', title: 'Main', coverage: 'required' }],
		viewports: [{ id: 'desktop', width: 1440, height: 900 }],
		tests: [{ id: 'flow', kind: 'e2e', runner: 'playwright', target: 'tests/e2e/flow.spec.ts' }],
		evidence: [
			{
				id: 'screens',
				kind: 'screenshot',
				states: ['main'],
				viewports: ['desktop'],
				required: true
			}
		]
	});

function record(state: string, ...cases: Array<[string, unknown, unknown]>) {
	recordExampleCases(
		{
			unitId: 'function.revision-registry',
			symbol: 'revisionRegistry',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases.map(([name, input, output]) => ({ name, input, output }))
	);
}

test('A revision with no manifests reports no registry and a gap', () => {
	const result = revisionRegistry([], []);
	expect(result).toEqual({
		available: false,
		gap: 'no unit registry is stored at this revision',
		units: [],
		scenarios: [],
		graph: { nodes: [], edges: [] }
	});
	record('empty-revision-has-no-registry', ['empty revision', [], result]);
});

test('Units come back sorted by id with the fields the manifest declares and nothing optional that is absent', () => {
	const unitA = manifest('a.unit', { composition: 'single' });
	const result = revisionRegistry([manifest('b.unit'), unitA], []);
	expect(result.available).toBe(true);
	expect(Object.hasOwn(result, 'gap')).toBe(false);
	expect(result.units.map((u) => u.id)).toEqual(['a.unit', 'b.unit']);
	expect(result.units[0]).toMatchObject(unitA);
	const optional =
		'composition helpers catalog configControls preview documentation emitted limits'.split(' ');
	for (const key of optional) expect(Object.hasOwn(result.units[1], key)).toBe(false);
	expect(Object.keys(result.units[1].contract)).toEqual(['inputs', 'outputs', 'errors']);
	record('units-sorted-by-id-with-plain-view', ['sorted plain view', ['b.unit', 'a.unit'], result]);
});

test('The graph holds one node per unit and scenario, dependency edges and covers edges', () => {
	const result = revisionRegistry(
		[
			manifest('a.unit', { dependencies: [{ unit: 'b.unit', via: 'imports' }] }),
			manifest('b.unit')
		],
		[scenario('z-scenario', ['a.unit']), scenario('m-scenario', ['a.unit', 'b.unit'])]
	);
	expect(result.scenarios.map((s) => s.id)).toEqual(['m-scenario', 'z-scenario']);
	expect(result.graph.nodes).toEqual([
		{ id: 'unit:a.unit', kind: 'unit' },
		{ id: 'unit:b.unit', kind: 'unit' },
		{ id: 'scenario:m-scenario', kind: 'scenario' },
		{ id: 'scenario:z-scenario', kind: 'scenario' }
	]);
	expect(result.graph.edges).toEqual([
		{ from: 'unit:a.unit', to: 'unit:b.unit', via: 'imports' },
		{ from: 'scenario:m-scenario', to: 'unit:a.unit', via: 'covers' },
		{ from: 'scenario:m-scenario', to: 'unit:b.unit', via: 'covers' },
		{ from: 'scenario:z-scenario', to: 'unit:a.unit', via: 'covers' }
	]);
	expect(result.units[0].dependencies).toEqual([{ unit: 'b.unit', via: 'imports' }]);
	record('graph-has-dependency-and-coverage-edges', ['graph edges', 'a.unit', result.graph]);
});

test('A scenario keeps its states, viewports, tests and evidence in the stored shape', () => {
	const result = revisionRegistry([], [scenario('s1', ['a.unit'])]);
	expect(result.available).toBe(false);
	expect(result.scenarios[0]).toMatchObject({
		id: 's1',
		title: 's1',
		kind: 'ui',
		units: ['a.unit'],
		states: [{ id: 'main', title: 'Main', coverage: 'required' }],
		viewports: [{ id: 'desktop', width: 1440, height: 900 }],
		tests: [{ id: 'flow', kind: 'e2e', runner: 'playwright' }],
		evidence: [{ id: 'screens', kind: 'screenshot', states: ['main'], viewports: ['desktop'] }]
	});
	expect(Object.hasOwn(result.scenarios[0].tests[0], 'target')).toBe(false);
	expect(Object.hasOwn(result.scenarios[0].evidence[0], 'required')).toBe(false);
	expect(Object.hasOwn(result.scenarios[0], 'video')).toBe(false);
	record('scenario-view-keeps-declared-fields', ['stored scenario', 's1', result.scenarios[0]]);
});

test('The unit version is a 16-character hash that changes with the manifest or an owned file', () => {
	const versionOf = (unit: ComponentManifest, blobs: Array<[string, string]> = []) =>
		revisionRegistry([unit], [], new Map(blobs)).units[0].version;
	const blob1: Array<[string, string]> = [['src/a.unit.ts', 'blob1']];
	const base = versionOf(manifest('a.unit'), blob1);
	const same = versionOf(manifest('a.unit'), blob1);
	const otherBlob = versionOf(manifest('a.unit'), [['src/a.unit.ts', 'blob2']]);
	const otherTitle = versionOf(manifest('a.unit', { title: 'other' }), blob1);
	const emptyBlobs = versionOf(manifest('a.unit'));
	const absentBlob = versionOf(manifest('a.unit'), [['src/a.unit.ts', 'absent']]);
	const docUnit = manifest('a.unit', { documentation: 'docs/a.md' });
	const doc1 = versionOf(docUnit, [['docs/a.md', 'doc1']]);
	const doc2 = versionOf(docUnit, [['docs/a.md', 'doc2']]);
	expect(base).toMatch(/^[a-f0-9]{16}$/);
	expect(same).toBe(base);
	expect(otherBlob).not.toBe(base);
	expect(otherTitle).not.toBe(base);
	expect(emptyBlobs).toBe(absentBlob);
	expect(doc1).not.toBe(doc2);
	const out = { base, otherBlob, otherTitle, emptyBlobs, doc1, doc2 };
	record('version-is-a-short-hash-of-manifest-and-files', ['version hashes', 'a.unit', out]);
});

test('Documentation, helpers, catalog and preview appear only when the manifest declares them', () => {
	const unit = manifest('a.unit', {
		documentation: 'docs/a.md',
		helperContracts: [{ name: 'h' }],
		catalog: { group: 'g' },
		preview: { kind: 'none' },
		configControls: [{ id: 'c' }]
	});
	const view = revisionRegistry([unit], []).units[0];
	expect(view.documentation).toEqual({
		path: 'docs/a.md',
		examples: [],
		gap: 'Document not loaded.'
	});
	expect(view.helpers).toEqual([{ name: 'h' }]);
	expect(view.catalog).toEqual({ group: 'g' });
	expect(view.preview).toEqual({ kind: 'none' });
	expect(view.configControls).toEqual([{ id: 'c' }]);
	record('documentation-and-optional-parts-are-carried', ['optional parts', 'a.unit', view]);
});

test('A unit with a baseline gets frozen limits, and a unit that emits an output gets emitted limits', () => {
	const entry = {
		metrics: { 'source-bytes': 100, complexity: 7, unrelated: 5, [emittedKey('wasm')]: 4096 },
		unmeasured: { dependencies: 'not measured' }
	};
	const baselines = new Map([['a.unit', entry]]) as unknown as Map<string, BudgetBaseline>;
	const wasmUnit = manifest('a.unit', {
		runtime: { kind: 'module', targets: [{ kind: 'wasm', entry: 'src/a.wasm.ts' }] }
	});
	const [u0, u1] = revisionRegistry([wasmUnit, manifest('b.unit')], [], new Map(), baselines).units;
	expect(u0.limits).toEqual({
		metrics: { 'source-bytes': 100, complexity: 7 },
		unmeasured: { dependencies: 'not measured' }
	});
	expect(u0.emitted).toEqual({ limits: { wasm: 4096 } });
	expect(Object.hasOwn(u1, 'emitted')).toBe(false);
	expect(Object.hasOwn(u1, 'limits')).toBe(false);
	const noBase = revisionRegistry([wasmUnit], []).units[0];
	expect(noBase.emitted).toEqual({ limits: {} });
	expect(Object.hasOwn(noBase, 'limits')).toBe(false);
	record(
		'baselines-add-limits-and-emitted-limits',
		['with baseline', 'a.unit', { limits: u0.limits, emitted: u0.emitted }],
		['without baseline', 'a.unit', { emitted: noBase.emitted }]
	);
});
