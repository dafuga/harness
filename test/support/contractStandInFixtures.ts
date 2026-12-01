import { resolve } from 'node:path';
import { createSsrHost } from '../../scripts/contract-tester/nodeRenderCheck';
import type { LockedRow, NodeSsrSpec } from '../../scripts/contract-tester/shadowTypes';
import { repoRoot, writeFixtures } from './contractBrowserFixtures';
import type { FixtureSet } from './contractBrowserFixtures.types';

export const STAND_IN_UNIT = 'fixture.stand-ins';

/** Real Svelte fixtures: each needs something plain JSON props cannot give. */
export const STAND_IN_SOURCES: Record<string, string> = {
	// Calls members of a prop, one of them on a value another member returned.
	'Caller.svelte': `<script>
	let { workspace } = $props();
</script>
<p class="path">{workspace.path()}</p>
<p class="name">{workspace.name}</p>
<p class="first">{workspace.projects()[0].title}</p>
<p class="deep">{workspace.bridge.snapshot().label()}</p>
`,
	// Calls a prop that is itself a function.
	'Direct.svelte': `<script>
	let { format } = $props();
</script>
<p class="out">{format()}</p>
`,
	// A store module: real state, a member function, and a constant.
	'store.svelte.ts': `export function createStore(seed = 'real') {
	let count = $state(1);
	return { get count() { return count; }, label: () => 'real ' + seed, seed };
}
export function explode() {
	throw new Error('no store today');
}
export const LIMIT = 3;
`,
	// Takes a store as a prop.
	'Built.svelte': `<script>
	let { store } = $props();
</script>
<p class="label">{store.label()}</p>
<p class="seed">{store.seed}</p>
<p class="count">{store.count}</p>
<p class="title">{store.title ?? 'untitled'}</p>
`,
	// Creates its own store from an import.
	'Uses.svelte': `<script>
	import { createStore, LIMIT } from './store.svelte';
	const store = createStore('own');
</script>
<p class="label">{store.label()}</p>
<p class="limit">{LIMIT}</p>
`,
	// Shows the pending, settled and failed state of a promise a prop member returns.
	'Await.svelte': `<script>
	let { source } = $props();
</script>
{#await source.load()}<p class="state">loading</p>{:then value}<p class="state">{value.title}</p>{:catch cause}<p class="state" role="alert">{cause.message}</p>{/await}
`
};

const COMPONENTS = [
	'Caller.svelte',
	'Direct.svelte',
	'Built.svelte',
	'Uses.svelte',
	'Await.svelte'
];

/** Writes the fixtures; the unit owns the components and not the store module. */
export function writeStandInFixtures(): FixtureSet & { owned: string[] } {
	const fx = writeFixtures(STAND_IN_SOURCES);
	return { ...fx, owned: COMPONENTS.map((name) => fx.file(name)) };
}

/** A real server-render host whose unit owns exactly the given files. */
export function standInSsrHost(owned: string[]) {
	return createSsrHost(repoRoot, (unitId) =>
		unitId === STAND_IN_UNIT ? owned.map((file) => resolve(repoRoot, file)) : undefined
	);
}

/** A node render row that reads the text of each selector, in order. */
export function textRow(
	componentFile: string,
	texts: Record<string, string>,
	ssr: Partial<NodeSsrSpec> = {}
): LockedRow {
	const checks = Object.entries(texts).map(([selector, equals]) => ({
		kind: 'text' as const,
		selector,
		equals
	}));
	return {
		caseId: 'stand-in',
		kind: 'state',
		arrange: '',
		call: '',
		assert: '',
		evidence: { lane: 'node', values: Object.values(texts), throws: null },
		ssr: { pkgDir: 'packages/reports', componentFile, checks, ...ssr }
	};
}
