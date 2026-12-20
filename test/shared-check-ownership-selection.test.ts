import { expect, test } from 'vitest';
import {
	selectOwnedPrCoverage,
	sharedInfraChange
} from '../scripts/shared-checks/checkOwnershipSelection';
import type { ImpactReport } from '../src/core/development-tooling/impactTypes';
import type { GraphEdge } from '../src/core/development-tooling/sourceTypes';
import { defaultUnitsConfig } from '../src/core/development-tooling/unitsConfig';
import {
	componentManifestSchema,
	scenarioManifestSchema
} from '../src/core/development-tooling/unitTypes';
import { emptySide, type RevisionSide } from '../src/workflows/development-tooling/loadRevisions';

const changed = 'packages/ui/src/components/Card.svelte';
const caller = 'packages/ui/src/pages/Home.svelte';
const distant = 'packages/ui/src/pages/Admin.svelte';
const seamFactory = 'packages/hub/src/lib/factories/CardsServerFactory.ts';
const routeHelper = 'packages/hub/src/routes/api/cards/handleCards.ts';
const ownerTest = 'packages/ui/test/card.test.ts';
const callerTest = 'packages/ui/test/home.test.ts';
const distantTest = 'packages/ui/test/admin.test.ts';
const seamTest = 'packages/hub/test/factories/cards-server-factory.test.ts';
const routeTest = 'packages/hub/test/routes/cards.test.ts';
const unrelatedTest = 'packages/ui/test/unrelated-dynamic.test.ts';
const unownedSource = 'packages/ui/src/utils/orphan.ts';

function unit(id: string, source: string) {
	return componentManifestSchema.parse({
		schemaVersion: 1,
		id,
		kind: 'component',
		title: id,
		responsibility: 'Test owner',
		responsibilityOrigin: 'declared',
		status: 'active',
		owns: { source: [source], symbols: ['default'] },
		contract: { origin: 'declared', inputs: [], outputs: [], errors: [] },
		dependencies: [],
		runtime: { kind: 'module', entry: source, targets: [{ kind: 'module', entry: source }] },
		scenarios: [],
		budgets: { size: 'frozen', complexity: 'frozen', performance: [] }
	});
}

function scenario(id: string, units: string[], cwd: string, target: string) {
	return scenarioManifestSchema.parse({
		schemaVersion: 1,
		id,
		title: id,
		kind: 'ui',
		units,
		states: [{ id: 'default', title: 'Default', coverage: 'required' }],
		viewports: [],
		tests: [{ id: 'e2e', kind: 'e2e', runner: 'command', target, cwd }],
		evidence: []
	});
}

function buildSide(edges: GraphEdge[], manifests = [unit('ui.card', changed)]): RevisionSide {
	const side = emptySide();
	const scenarios = [scenario('cards-ui', ['ui.card'], 'packages/ui', 'test/card.test.ts')];
	return {
		...side,
		config: {
			...defaultUnitsConfig,
			workspaces: [
				{ root: '.', name: '' },
				{ root: 'packages/ui', name: 'ui' },
				{ root: 'packages/hub', name: 'hub' }
			]
		},
		manifests,
		scenarios,
		graph: {
			nodes: [
				{ id: `file:${changed}`, kind: 'source' },
				{ id: `file:${caller}`, kind: 'source' },
				{ id: `file:${distant}`, kind: 'source' },
				{ id: `file:${seamFactory}`, kind: 'source' },
				{ id: `file:${routeHelper}`, kind: 'source' },
				{ id: `file:${ownerTest}`, kind: 'test' },
				{ id: `file:${callerTest}`, kind: 'test' },
				{ id: `file:${distantTest}`, kind: 'test' },
				{ id: `file:${seamTest}`, kind: 'test' },
				{ id: `file:${routeTest}`, kind: 'test' },
				{ id: `file:${unrelatedTest}`, kind: 'test' },
				{ id: 'unit:ui.card', kind: 'unit' },
				{ id: 'unit:hub.cards', kind: 'unit' },
				{ id: 'scenario:cards-ui', kind: 'scenario' }
			],
			edges,
			uncertain: [
				{ node: `file:${unrelatedTest}`, reason: 'non-literal-import', detail: 'import(name)' }
			]
		}
	};
}

function report(changedEntries: ImpactReport['changed'], expanded = false): ImpactReport {
	return {
		base: 'old',
		head: 'new',
		runtime: 'module',
		expanded,
		changed: changedEntries,
		units: { direct: [], indirect: [], added: [], removed: [] },
		tests: { selected: [], excluded: [], removed: [] },
		scenarios: { affected: [], unaffected: [] },
		uncertain: []
	};
}

test('selects owning tests, direct callers and their tests, and seam contract tests without transitive or unrelated blast', () => {
	const edges: GraphEdge[] = [
		{ from: 'unit:ui.card', to: `file:${changed}`, via: 'owns' },
		{ from: `file:${ownerTest}`, to: `file:${changed}`, via: 'import' },
		{ from: 'scenario:cards-ui', to: 'unit:ui.card', via: 'covers' },
		{ from: `file:${caller}`, to: `file:${changed}`, via: 'import' },
		{ from: `file:${callerTest}`, to: `file:${caller}`, via: 'import' },
		{ from: `file:${distant}`, to: `file:${caller}`, via: 'import' },
		{ from: `file:${distantTest}`, to: `file:${distant}`, via: 'import' },
		{ from: `file:${caller}`, to: 'unit:hub.cards', via: 'http' },
		{ from: `file:${seamTest}`, to: 'unit:hub.cards', via: 'contract' }
	];
	const side = buildSide(edges);
	const picked = selectOwnedPrCoverage(
		side,
		side,
		report([{ path: changed, classification: 'source', status: 'modified' }])
	);
	expect(picked).toBeDefined();
	expect([...picked!.selectedTests].sort()).toEqual([callerTest, ownerTest, seamTest].sort());
	expect(picked!.scenarios.map((s) => s.id)).toEqual(['cards-ui']);
	expect(picked!.owners).toEqual(['ui.card']);
	expect(picked!.directCallers).toEqual(
		[`file:${caller}`, `file:${ownerTest}`, 'scenario:cards-ui'].sort()
	);
	expect(picked!.seamTests).toEqual([seamTest]);
});

test('selects changed route-local helpers with their direct callers and tests', () => {
	const edges: GraphEdge[] = [
		{ from: `file:${routeTest}`, to: `file:${routeHelper}`, via: 'import' },
		{ from: `file:${seamFactory}`, to: `file:${routeHelper}`, via: 'import' },
		{ from: `file:${seamTest}`, to: `file:${seamFactory}`, via: 'import' }
	];
	const side = buildSide(edges, []);
	const picked = selectOwnedPrCoverage(
		side,
		side,
		report([{ path: routeHelper, classification: 'source', status: 'modified' }])
	);
	expect([...picked!.selectedTests].sort()).toEqual([routeTest, seamTest].sort());
});

test('shared infrastructure changes are detected for full-suite fallback', () => {
	expect(
		sharedInfraChange(
			report([
				{
					path: 'scripts/shared-checks/checkPlanning.ts',
					classification: 'other',
					status: 'modified'
				}
			])
		)
	).toBe('scripts/shared-checks/checkPlanning.ts');
	expect(
		sharedInfraChange(
			report([{ path: 'package.json', classification: 'global', status: 'modified' }])
		)
	).toBe('package.json');
	expect(
		sharedInfraChange(report([{ path: 'bun.lock', classification: 'global', status: 'modified' }]))
	).toBe('bun.lock');
	expect(
		sharedInfraChange(
			report([
				{
					path: '.github/workflows/harness-verify.yml',
					classification: 'other',
					status: 'modified'
				}
			])
		)
	).toBe('.github/workflows/harness-verify.yml');
	expect(
		sharedInfraChange(report([{ path: changed, classification: 'source', status: 'modified' }]))
	).toBeUndefined();
});

test('selectOwnedPrCoverage falls back on global, unowned non-route source, and expanded impact', () => {
	const side = buildSide([{ from: `file:${ownerTest}`, to: `file:${changed}`, via: 'import' }]);
	expect(
		selectOwnedPrCoverage(
			side,
			side,
			report([{ path: 'package.json', classification: 'global', status: 'modified' }])
		)
	).toBeUndefined();
	expect(
		selectOwnedPrCoverage(
			side,
			side,
			report([{ path: unownedSource, classification: 'source', status: 'modified' }])
		)
	).toBeUndefined();
	expect(
		selectOwnedPrCoverage(
			side,
			side,
			report([{ path: changed, classification: 'source', status: 'modified' }], true)
		)
	).toBeUndefined();
});
