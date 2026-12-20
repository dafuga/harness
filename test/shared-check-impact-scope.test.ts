import { expect, test } from 'vitest';
import { scopeCheckImpact } from '../scripts/shared-checks/checkImpactScope';
import { needsVisualScope, scopeVisualChecks } from '../scripts/shared-checks/checkVisualSelection';
import type { GraphEdge, ResolvedReference } from '../src/core/development-tooling/sourceTypes';
import type { ImpactReport } from '../src/core/development-tooling/impactTypes';
import { defaultUnitsConfig } from '../src/core/development-tooling/unitsConfig';
import { scenarioManifestSchema } from '../src/core/development-tooling/unitTypes';
import { emptySide, type RevisionSide } from '../src/workflows/development-tooling/loadRevisions';

const source = 'packages/service/src/utils/a.ts';
const ui = 'packages/ui/test/capture.test.ts';
const owned = 'packages/service/test/integration.test.ts';
const view = 'packages/ui/src/components/View.svelte';
const unrelated = {
	via: 'url',
	typeOnly: false,
	uncertain: { reason: 'unresolved-import', detail: '../src/generated.css' }
} as const;
const opaque = {
	via: 'dynamic-import',
	typeOnly: false,
	uncertain: { reason: 'non-literal-import', detail: 'import(name)' }
} as const;
const directory = {
	via: 'url',
	typeOnly: false,
	uncertain: { reason: 'unresolved-import', detail: '../src/utils/' }
} as const;

test('workspace scope keeps resolved cross-workspace consumers and retains genuinely opaque references', () => {
	const base = revision('old', [
		{ path: ui, reference: unrelated },
		{ path: ui, reference: opaque }
	]);
	const head = revision('new', [
		{ path: ui, reference: unrelated },
		{ path: ui, reference: opaque }
	]);
	const scoped = scopeCheckImpact(base, head);
	expect(scoped.head.graph.uncertain.map(({ detail }) => detail)).toEqual(['import(name)']);

	const linked = revision(
		'new',
		[{ path: ui, reference: unrelated }],
		[
			{ from: `file:${view}`, to: `file:${source}`, via: 'import' },
			{ from: `file:${ui}`, to: `file:${view}`, via: 'import' }
		]
	);
	expect(scopeCheckImpact(base, linked).head.graph).toMatchObject({
		edges: linked.graph.edges,
		uncertain: [expect.objectContaining({ detail: '../src/generated.css' })]
	});
});

test('a tracked directory reference becomes a dependency on its files', () => {
	const base = revision('old', [{ path: owned, reference: directory }]);
	const head = revision('new', [{ path: owned, reference: directory }]);
	const scope = scopeCheckImpact(base, head);
	expect(scope.head.graph.uncertain).toEqual([]);
	expect(scope.head.graph.edges).toContainEqual({
		from: `file:${owned}`,
		to: `file:${source}`,
		via: 'url'
	});
});

test('non-UI changes drop only shell captures without a known dependency', () => {
	const manifest = {
		schemaVersion: 1,
		id: 'visual-desktop.style.test',
		title: 'Visual',
		kind: 'ui',
		units: ['desktop.style.test'],
		states: [{ id: 'default', title: 'Default', coverage: 'required' }],
		viewports: [],
		tests: [
			{
				id: 'capture',
				kind: 'e2e',
				runner: 'command',
				target: 'bun x playwright test test/capture.test.ts',
				cwd: 'packages/ui'
			}
		],
		evidence: [
			{
				id: 'screens',
				kind: 'screenshot',
				states: ['default'],
				viewports: ['desktop'],
				build: 'shell-fixture',
				required: true
			}
		]
	} as const;
	const visual = scenarioManifestSchema.parse(manifest);
	const backend: Pick<ImpactReport, 'changed'> = {
		changed: [{ path: source, classification: 'source', status: 'modified' }]
	};
	const visualEdit: Pick<ImpactReport, 'changed'> = {
		changed: [{ path: view, classification: 'source', status: 'modified' }]
	};
	const known: Pick<ImpactReport, 'scenarios' | 'tests'> = {
		scenarios: { affected: [], unaffected: [] },
		tests: { selected: [], excluded: [], removed: [] }
	};
	expect(needsVisualScope(backend, [visual])).toBe(true);
	expect(needsVisualScope(visualEdit, [visual])).toBe(false);
	const selected = new Set([ui, owned]);
	expect(scopeVisualChecks([visual], selected, known)).toEqual([]);
	expect(selected).toEqual(new Set([owned]));
	const changedVisual = new Set([ui, owned]);
	expect(scopeVisualChecks([visual], changedVisual, known, new Set([ui]))).toEqual([]);
	expect(changedVisual).toEqual(new Set([ui, owned]));
	known.scenarios.affected.push(visual.id);
	expect(scopeVisualChecks([visual], selected, known)).toEqual([visual]);
});

function revision(
	hash: string,
	refs: Array<{ path: string; reference: ResolvedReference }>,
	edges: GraphEdge[] = []
): RevisionSide {
	const side = emptySide();
	return {
		...side,
		config: {
			...defaultUnitsConfig,
			workspaces: [
				{ root: '.', name: '' },
				{ root: 'packages/service', name: 'service' },
				{ root: 'packages/ui', name: 'ui' }
			]
		},
		entries: [{ path: source, hash }],
		graph: {
			nodes: [
				{ id: `file:${source}`, kind: 'source' },
				{ id: `file:${view}`, kind: 'source' },
				{ id: `file:${ui}`, kind: 'test' },
				{ id: `file:${owned}`, kind: 'test' }
			],
			edges,
			uncertain: refs.flatMap(({ path, reference }) =>
				reference.uncertain ? [{ node: `file:${path}`, ...reference.uncertain }] : []
			)
		},
		index: {
			...side.index,
			files: new Map(
				refs.map(({ path }) => [
					path,
					{
						references: refs
							.filter((entry) => entry.path === path)
							.map(({ reference }) => reference)
					} as never
				])
			)
		}
	};
}
