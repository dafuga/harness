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
	'outside.svelte.ts': `export const createOutside = () => ({ count: 1 });\n`,
	// An endpoint: reads the request, locals and platform, imports a reader, throws kit answers.
	'+server.ts': `import { error, json, redirect } from '@sveltejs/kit';
import { readItem } from './outside.items';
export async function GET({ url, params, locals, platform }) {
	if (!locals.user) error(401, 'Sign in first');
	if (url.searchParams.has('old')) redirect(307, '/items/' + params.id);
	const item = await readItem(params.id);
	if (!item) throw new TypeError('no item');
	const region = platform?.env?.REGION ?? null;
	return json({ item, by: locals.user, region }, { headers: { 'cache-control': 'no-store' } });
}
export async function POST({ request, locals }) {
	const saved = await locals.db.save((await request.json()).title);
	const kind = request.headers.get('x-kind') ?? 'none';
	return new Response('saved ' + saved, { status: 201, headers: { 'x-kind': kind } });
}
export const PUT = () => 'not a response';
`,
	'outside.items.ts': `export const readItem = async (id: string) => ({ title: 'real ' + id });\n`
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

/** A request to the fixture endpoint for item 7, and the answer members that must be read. */
export function endpoint(
	file: string,
	request: InvokeData,
	answer: Record<string, unknown>,
	more: InvokeData = {}
): InvokeData {
	const base = { method: 'GET', url: 'http://localhost/items/7', params: { id: '7' } };
	const call = { pkgDir: KIND_PKG, file, export: String(request.method ?? 'GET') };
	return { ...call, request: { ...base, ...request }, expect: observe(answer), ...more };
}
