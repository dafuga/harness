import type { LockedEvidence, LockedRow } from '../../scripts/contract-tester/shadowTypes';
import { writeFixtures } from './contractBrowserFixtures';
import type { InvokeData, KindFixtures } from './contractShadowKindRows.types';

export const KIND_UNIT = 'fixture.kinds';
export const KIND_PKG = 'packages/reports';

/** Small real modules, one per kind of module the shadow lanes decide. */
export const KIND_SOURCES: Record<string, string> = {
	// A store: rune state behind getters, a derived value, methods, and a module-level store.
	'counter.svelte.ts': `let total = $state(0);
export const shared = {
	get total() { return total; },
	bump() { total += 1; }
};
export function createCounter(start = 0) {
	let count = $state(start);
	let log = $state<string[]>([]);
	const doubled = $derived(count * 2);
	return {
		label: 'counter',
		get count() { return count; },
		get doubled() { return doubled; },
		get log() { return log; },
		add(by = 1) { count += by; log = [...log, 'add ' + by]; return count; },
		async load(read: () => Promise<number>) { count = await read(); },
		fail() { throw new RangeError('too far'); },
		spin() { for (;;) {} }
	};
}
`,
	'outside.svelte.ts': `export const createOutside = () => ({ count: 1 });\n`
};

/** Writes the fixtures under the reports package, so its Vite server compiles them. */
export function writeKindFixtures(): KindFixtures {
	const fx = writeFixtures(KIND_SOURCES);
	const owned = Object.keys(KIND_SOURCES)
		.filter((name) => !name.startsWith('outside.'))
		.map((name) => fx.file(name));
	return {
		...fx,
		owned,
		lookup: (unitId) => (unitId === KIND_UNIT ? { owned, reachable: [] } : null)
	};
}

/** A node row whose free text says nothing, so only `invoke` can decide it. */
export function invokeRow(
	caseId: string,
	invoke: InvokeData,
	evidence?: LockedEvidence
): LockedRow {
	const text = { arrange: 'see data', call: 'see data', assert: 'see data' };
	return { caseId, kind: 'state', ...text, evidence: evidence ?? { lane: 'node' }, invoke };
}

/** `expect.observe` data: each path with the value it must hold. */
export const observe = (values: Record<string, unknown>) => ({
	observe: Object.entries(values).map(([value, equals]) => ({ value, equals }))
});

/** `createCounter(1)` of the fixture store, then the steps, then the state that must be read. */
export function counter(
	file: string,
	then: unknown[],
	state: Record<string, unknown>,
	more: InvokeData = {}
): InvokeData {
	const steps = then.length ? { then } : {};
	const call = { pkgDir: KIND_PKG, file, export: 'createCounter', args: [1] };
	return { ...call, ...steps, expect: observe(state), ...more };
}
