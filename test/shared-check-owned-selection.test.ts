import { expect, test } from 'vitest';
import { narrowOwnedUncertainty } from '../scripts/shared-checks/checkImpactScope';
import type { ResolvedReference } from '../src/core/development-tooling/sourceTypes';
import { defaultUnitsConfig } from '../src/core/development-tooling/unitsConfig';
import { componentManifestSchema } from '../src/core/development-tooling/unitTypes';
import { emptySide, type RevisionSide } from '../src/workflows/development-tooling/loadRevisions';

const source = 'packages/service/src/utils/a.ts';
const owned = 'packages/service/test/integration.test.ts';
const ui = 'packages/ui/test/capture.test.ts';
const view = 'packages/ui/src/components/View.svelte';

const ref = (
	via: ResolvedReference['via'],
	reason: 'non-literal-import' | 'unresolved-import',
	detail: string
): ResolvedReference => ({ via, typeOnly: false, uncertain: { reason, detail } });

const opaque = ref('dynamic-import', 'non-literal-import', 'import(name)');
const unrelated = ref('url', 'unresolved-import', '../src/generated.css');
const httpFetch = ref('http', 'non-literal-import', 'fetch(url, init)');

test('owned narrowing drops unrelated URL and HTTP seeds but retains opaque import targets', () => {
	const refs = [
		{ path: view, reference: httpFetch },
		{ path: owned, reference: opaque },
		{ path: ui, reference: unrelated }
	];
	const result = narrowOwnedUncertainty(ownedRevision('old', refs), ownedRevision('new', refs));
	for (const side of [result.base, result.head])
		expect(side.graph.uncertain.map((entry) => entry.detail)).toEqual(['import(name)']);
});

test('owned narrowing retains changed-file, static-import, and matching dynamic-import uncertainty', () => {
	const refs = [
		{ path: source, reference: opaque },
		{ path: source, reference: httpFetch },
		{ path: ui, reference: ref('dynamic-import', 'non-literal-import', 'import(aliases[key])') },
		{
			path: ui,
			reference: ref('dynamic-import', 'non-literal-import', "import('./views/' + name)")
		},
		{ path: owned, reference: ref('import', 'unresolved-import', './missing') },
		{
			path: owned,
			reference: ref('dynamic-import', 'non-literal-import', 'import(`../src/utils/${name}.ts`)')
		},
		{
			path: owned,
			reference: ref('dynamic-import', 'non-literal-import', 'import(`../src/utils/a-${name}.ts`)')
		},
		{
			path: ui,
			reference: ref('dynamic-import', 'non-literal-import', "import(join(dir, 'utils/a.ts'))")
		}
	];
	const narrowed = narrowOwnedUncertainty(ownedRevision('old', refs), ownedRevision('new', refs));
	expect(narrowed.head.graph.uncertain.map(({ detail }) => detail)).toEqual(
		refs.map(({ reference }) => reference.uncertain!.detail)
	);
});

test('owned narrowing falls back on unowned, multiply-owned, or global changes', () => {
	const refs = [{ path: ui, reference: opaque }];
	expect(
		narrowOwnedUncertainty(revision('old', refs), revision('new', refs)).head.graph.uncertain
	).toHaveLength(1);
	const multi = (hash: string) => ownedRevision(hash, refs, ['unit.a', 'unit.b']);
	expect(narrowOwnedUncertainty(multi('old'), multi('new')).head.graph.uncertain).toHaveLength(1);
	const global = (hash: string) => ({
		...ownedRevision(hash, refs),
		entries: [{ path: 'package.json', hash }]
	});
	expect(narrowOwnedUncertainty(global('old'), global('new')).head.graph.uncertain).toHaveLength(1);
});

function ownedRevision(
	hash: string,
	refs: Array<{ path: string; reference: ResolvedReference }>,
	ownerIds: string[] = ['service.util.a']
): RevisionSide {
	return {
		...revision(hash, refs),
		manifests: ownerIds.map((id) =>
			componentManifestSchema.parse({
				schemaVersion: 1,
				id,
				kind: 'function',
				title: id,
				responsibility: 'Test owner',
				responsibilityOrigin: 'declared',
				status: 'active',
				owns: { source: [source], symbols: ['a'] },
				contract: { origin: 'declared', inputs: [], outputs: [], errors: [] },
				dependencies: [],
				runtime: { kind: 'module', entry: source, targets: [{ kind: 'module', entry: source }] },
				scenarios: [],
				budgets: { size: 'frozen', complexity: 'frozen', performance: [] }
			})
		)
	};
}

function revision(
	hash: string,
	refs: Array<{ path: string; reference: ResolvedReference }>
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
			edges: [],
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
