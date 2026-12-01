import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { assertionOperands } from '../scripts/contract-pipeline/contractAssertionCases';
import { readSkeleton } from '../scripts/contract-pipeline/stepAssemble';
import { buildCase } from '../scripts/contract-pipeline/stepCase';
import type { StepCheck } from '../scripts/contract-pipeline/stepCheck';
import {
	fixtureBody,
	placeFixtures,
	type RowFixture
} from '../scripts/contract-pipeline/stepFixture';

const fixture: RowFixture = {
	file: 'src/components/Search.svelte',
	props: '{"items":[{"id":"a","name":"orphan"}]}',
	answers: [
		{ prop: 'onpick', how: 'records', value: null },
		{ prop: 'workspace.path', how: 'returns', value: '"/p/x"' },
		{ prop: 'bridge.load', how: 'resolves', value: '[1]' },
		{ prop: 'bridge.send', how: 'rejects', value: 'Offline' }
	],
	bindings: ['value'],
	children: null,
	path: '/app/a',
	actions: [
		{ do: 'click', role: 'button', name: 'Search entities', selector: null, value: null },
		{ do: 'fill', role: null, name: null, selector: 'dialog[open] input', value: 'orphan' },
		{ do: 'press', role: null, name: null, selector: null, value: 'Enter' }
	],
	checks: [
		{ read: 'count', role: null, name: null, selector: 'dialog[open] a', of: null, expect: 1 },
		{
			read: 'attribute',
			role: null,
			name: null,
			selector: 'dialog[open] a',
			of: 'href',
			expect: '/p/x'
		},
		{ read: 'calls', role: null, name: null, selector: null, of: 'onpick', expect: 0 },
		{ read: 'historyAdded', role: null, name: null, selector: null, of: null, expect: 1 }
	]
};
const name = 'h12bs4 contract found #search-open';
const evidence = [{ lane: 'browser', values: [1, '/p/x', 0], throws: null }];
const skeletonSource = [
	'// @harness-contract-cases ' + JSON.stringify([name]),
	'// @harness-assertion-operands ' + JSON.stringify(evidence),
	"import { expect, test } from 'vitest';",
	"import { browserCase } from 'scripts/contract-pipeline/browserCase';",
	`test(${JSON.stringify(name)}, () => browserCase(async ({ page, mount }) => { throw new Error('Implement this locked assertion.'); }));`,
	''
].join('\n');
const row = { title: 'Found', arrange: 'one entity', call: 'type orphan', assert: 'one link' };
const directories: string[] = [];

afterEach(async () => {
	for (const directory of directories.splice(0)) await rm(directory, { recursive: true });
});

async function build(failing: (source: string) => string | undefined, replies: unknown[]) {
	const cwd = await mkdtemp(join(tmpdir(), 'step-fixture-'));
	directories.push(cwd);
	const prompts: string[] = [];
	const check: StepCheck = async (file) => {
		const diagnostic = failing(await readFile(join(cwd, file), 'utf8'));
		return { ok: !diagnostic, diagnostic } as Awaited<ReturnType<StepCheck>>;
	};
	const skeleton = readSkeleton(skeletonSource, assertionOperands(skeletonSource));
	const outcome = await buildCase(
		{
			cwd,
			testPath: 'generated.component.test.ts',
			rows: [{ ...row, fixture }],
			skeleton,
			ask: async ({ prompt }) => {
				prompts.push(prompt);
				return replies.shift();
			},
			check,
			signal: new AbortController().signal
		},
		{ imports: [], setup: '', bodies: new Map() },
		skeleton.cases[0],
		0,
		{ tries: 1 }
	);
	return { outcome, prompts };
}

it('writes the mount, the actions and one waited expect per check from fixture data', () => {
	const body = fixtureBody(fixture) ?? '';
	expect(body.split('\n')[0]).toBe(
		'await mount("src/components/Search.svelte", {"items":[{"id":"a","name":"orphan"}]}, ["onpick"], {"returns":{"workspace.path":"/p/x"},"resolves":{"bridge.load":[1]},"rejects":{"bridge.send":"Offline"},"bindings":["value"],"path":"/app/a"});'
	);
	expect(body).toContain('const historyStart = await page.evaluate(() => history.length);');
	expect(body).toContain(
		'await page.getByRole("button", { name: "Search entities" }).first().click();'
	);
	expect(body).toContain('await page.locator("dialog[open] input").first().fill("orphan");');
	expect(body).toContain('await page.keyboard.press("Enter");');
	expect(body).toContain(
		'const read1 = async () => (await page.locator("dialog[open] a").count());'
	);
	expect(body).toContain('expect(await read2()).toBe("/p/x");');
	expect(body).toContain('.getAttribute("href") : undefined)');
	expect(body).toContain('expect(await read4()).toBe(1);');
});

it('gives no test for data that cannot be mounted', () => {
	expect(fixtureBody({ ...fixture, props: '{not json' })).toBeUndefined();
	expect(fixtureBody({ ...fixture, actions: [] })).toBeUndefined();
	expect(fixtureBody(null)).toBeUndefined();
});

it('accepts a fixture test that passes its run without asking the model', async () => {
	const { outcome, prompts } = await build(() => undefined, []);
	expect(outcome.ok).toBe(true);
	expect(outcome.attempts).toBe(0);
	expect(outcome.body).toBe(fixtureBody(fixture));
	expect(prompts).toEqual([]);
});

it('hands a failed fixture test and its result to the model as the starting point', async () => {
	const reply = {
		imports: [],
		body: (fixtureBody(fixture) ?? '').replace('"orphan");', '"Orphan");')
	};
	const { outcome, prompts } = await build(
		(source) => (source.includes('fill("orphan")') ? 'locator.fill: Timeout 4000ms' : undefined),
		[reply]
	);
	expect(prompts).toHaveLength(1);
	expect(prompts[0]).toContain('from the contract author’s fixture data');
	expect(prompts[0]).toContain('locator.fill: Timeout 4000ms');
	expect(prompts[0]).toContain('fill("orphan")');
	expect(outcome.ok).toBe(true);
	expect(outcome.attempts).toBe(1);
});

it('sets the fixture file to a component the unit owns', () => {
	const rows = [{ fixture: { ...fixture, file: 'Search.svelte' } }, { fixture: null }];
	const owned = [
		'packages/reports/src/components/Search.svelte',
		'packages/reports/src/components/shared/Search.svelte',
		'packages/reports/src/components/search.ts'
	];
	placeFixtures(rows, 'packages/reports', owned);
	expect(rows[0].fixture?.file).toBe('src/components/Search.svelte');
	rows[0].fixture!.file = 'src/components/shared/Search.svelte';
	placeFixtures(rows, 'packages/reports', owned);
	expect(rows[0].fixture?.file).toBe('src/components/shared/Search.svelte');
	rows[0].fixture!.file = 'Other.svelte';
	placeFixtures(rows, 'packages/reports', owned);
	expect(rows[0].fixture?.file).toBe('src/components/Search.svelte');
	placeFixtures(rows, 'packages/reports', ['packages/reports/src/components/search.ts']);
	expect(rows[0].fixture?.file).toBe('src/components/Search.svelte');
});
