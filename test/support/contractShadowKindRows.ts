import { expect } from 'vitest';
import { decideCallRow } from '../../scripts/contract-tester/callRow';
import type { LockedEvidence, LockedRow } from '../../scripts/contract-tester/shadowTypes';
import { repoRoot, writeFixtures } from './contractBrowserFixtures';
import type { InvokeData, KindCase, KindFixtures } from './contractShadowKindRows.types';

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
	'outside.items.ts': `export const readItem = async (id: string) => ({ title: 'real ' + id });\n`,
	// A command module: a registration function and a class with an injected dependency.
	'cli.ts': `import type { Command } from 'commander';
export function registerGreet(program: Command) {
	const greet = program.command('greet <name>').option('--shout');
	greet.action((name: string, options: { shout?: boolean }) => {
		console.log(options.shout ? ('Hello ' + name).toUpperCase() : 'Hello ' + name);
	});
	program.command('warn').action(() => {
		console.error('careful');
		process.exitCode = 3;
	});
	program.command('quit').action(() => {
		process.stdout.write('bye\\n');
		process.exit(4);
	});
	program.command('boom').action(() => {
		throw new RangeError('broken');
	});
}
export class ListCommand {
	constructor(private deps: { list(): Promise<string[]> }) {}
	register(program: Command) {
		program.command('list').action(async () => console.log(JSON.stringify(await this.deps.list())));
	}
}
`,
	'outside.cli.ts': `export const registerOutside = () => undefined;\n`,
	// A page, a layout that reads the current address, and the load function of the page.
	'+page.svelte': `<script>
	let { data, form } = $props();
</script>
<h1>{data.title}</h1>
<ul>{#each data.items as item}<li class:done={item.done}>{item.name}</li>{/each}</ul>
{#if form?.error}<p role="alert">{form.error}</p>{/if}
`,
	'+layout.svelte': `<script>
	import { page } from '$app/state';
	let { data, children } = $props();
	const current = $derived(page.url.pathname === '/' ? 'page' : undefined);
</script>
<nav><a href="/" aria-current={current}>Home</a><span class="user">{data.user}</span></nav>
<main>{@render children()}</main>
`,
	'+page.ts': `import { error, redirect } from '@sveltejs/kit';
export async function load({ params, url, fetch, parent }) {
	if (params.id === 'old') redirect(308, '/items/new');
	const response = await fetch('/api/items/' + params.id);
	if (response.status === 404) error(404, 'No item ' + params.id);
	const { user } = await parent();
	return { item: await response.json(), user, tab: url.searchParams.get('tab') ?? 'all' };
}
`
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

/** Decides each row in the call lane and compares its verdict, and the reason where one is given. */
export async function expectKindVerdicts(fx: KindFixtures, cases: KindCase[]): Promise<void> {
	for (const [name, verdict, invoke, reason] of cases) {
		const result = await decideCallRow(repoRoot, KIND_UNIT, invokeRow(name, invoke), fx.lookup);
		expect(`${name}: ${result?.verdict}`, result?.reason).toBe(`${name}: ${verdict}`);
		if (reason) expect(result?.reason).toContain(reason);
	}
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

/** A command line of the fixture command module and what it must exit with and write. */
export function commandLine(
	file: string,
	argv: string[],
	ran: [exit: number, stdout: string, stderr: string],
	more: InvokeData = {}
): InvokeData {
	const [exit, stdout, stderr] = ran;
	const expect = { returns: { exit, stdout, stderr } };
	return { file, export: 'registerGreet', argv, expect, ...more };
}

/** `load` of the fixture page for item `id`: `fetch` answers `response`, `parent` gives a user. */
export function load(file: string, id: string, response: unknown, expect: unknown): InvokeData {
	const url = { $url: `http://localhost/items/${id}?tab=open` };
	const event = { params: { id }, url, fetch: { $fake: 'fetch' }, parent: { $fake: 'parent' } };
	const fakes = {
		fetch: { always: { resolves: response } },
		parent: { always: { resolves: { user: 'Ada' } } }
	};
	const call = { pkgDir: KIND_PKG, file, export: 'load', args: [event], await: true };
	return { ...call, fakes, expect };
}
