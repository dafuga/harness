import { afterAll, beforeAll, expect, test } from 'vitest';
import { runBrowserLaneRow } from '../scripts/contract-tester/browserRowRoute';
import { checkPlainNodeRenderRow } from '../scripts/contract-tester/nodeRenderCheck';
import { fixtureHost, writeFixtures, type FixtureSet } from './support/contractBrowserFixtures';
import { fixtureRow, LINE, lineSource, renderedRow } from './support/contractPageTextRows';

async function rendered(equals: string, locked: string, body = LINE) {
	const check = { kind: 'text', selector: 'span.chat-author', equals };
	const { row, host } = renderedRow(check, locked, body);
	return (await checkPlainNodeRenderRow('u', row, host))?.verdict;
}

test('node render: a locked text with edge whitespace is proven by the text it names', async () => {
	expect(await rendered('You: ', 'You: ')).toBe('proven');
	expect(await rendered('\tYou:\n', '\tYou:\n')).toBe('proven');
	expect(await rendered('You:', 'You:')).toBe('proven');
	expect(await rendered('You: ', 'You: ', LINE.replace('You: ', ' You:'))).toBe('proven');
});

test('node render: other text, and a value the evidence does not lock, stay refused', async () => {
	expect(await rendered('Agent: ', 'Agent: ')).toBe('refused');
	expect(await rendered('You: ', 'You: ', LINE.replace('You: ', 'You : '))).toBe('refused');
	expect(await rendered('You: h', 'You: h')).toBe('refused');
	expect(await rendered('You:', 'You: ')).toBe('refused');
	expect(await rendered('You: ', 'You:')).toBe('refused');
});

let fx: FixtureSet;
let host: ReturnType<typeof fixtureHost>;
const UNIT = 'fixture.line';

beforeAll(() => {
	fx = writeFixtures({ 'Line.svelte': lineSource('You: '), 'Other.svelte': lineSource('Agent: ') });
	host = fixtureHost({ [UNIT]: [fx.file('Line.svelte'), fx.file('Other.svelte')] });
});

afterAll(async () => {
	await host?.close();
	fx?.cleanup();
});

test('browser: a locked text with edge whitespace is proven, and refused on other text', async () => {
	const verdict = async (name: string, expect: string, locked = expect) => {
		const check = { read: 'text', selector: '.chat-author', expect };
		return (await runBrowserLaneRow(host, UNIT, fixtureRow(fx.file(name), check, locked))).verdict;
	};
	expect(await verdict('Line.svelte', 'You: ')).toBe('proven');
	expect(await verdict('Line.svelte', ' You:')).toBe('proven');
	expect(await verdict('Line.svelte', 'You:')).toBe('proven');
	expect(await verdict('Other.svelte', 'You: ')).toBe('refused');
	expect(await verdict('Line.svelte', 'You: h')).toBe('refused');
	expect(await verdict('Line.svelte', 'You:', 'You: ')).toBe('refused');
}, 60_000);
