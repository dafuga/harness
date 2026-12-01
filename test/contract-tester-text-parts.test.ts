import { afterAll, beforeAll, expect, test } from 'vitest';
import { runBrowserLaneRow } from '../scripts/contract-tester/browserRowRoute';
import { checkPlainNodeRenderRow } from '../scripts/contract-tester/nodeRenderCheck';
import { judgeText } from '../scripts/contract-tester/pageText';
import { fixtureToBrowserSpec } from '../scripts/contract-tester/pipelineFixture';
import { fixtureHost, writeFixtures, type FixtureSet } from './support/contractBrowserFixtures';
import { fixtureRow, LINE, lineSource, renderedRow } from './support/contractPageTextRows';

const status = (...args: Parameters<typeof judgeText>) => judgeText(...args).status;

test('text and expected value lose the same edge whitespace, and nothing else', () => {
	expect(judgeText('text', ' You: ', 'You: ')).toEqual({ status: 'pass', observed: 'You: ' });
	expect(status('text', 'You:', '\tYou: \n')).toBe('pass');
	expect(status('text', 'You: hi', 'You: ')).toBe('fail');
	expect(status('text', 'You:  hi', 'You: hi')).toBe('fail');
	expect(status('text', '', '')).toBe('pass');
	expect(status('text', 'You:', undefined)).toBe('invalid');
	expect(status('text', '7', 7)).toBe('invalid');
});

test('a start or part of the text keeps the whitespace that sits inside the text', () => {
	expect(judgeText('textStartsWith', '\n You: hi', ' You: ')).toEqual({
		status: 'pass',
		observed: ' You: '
	});
	expect(status('textStartsWith', 'You: ', 'You: ')).toBe('pass');
	expect(status('textStartsWith', 'You:hi', 'You: ')).toBe('fail');
	expect(status('textStartsWith', 'Agent: You: ', 'You: ')).toBe('fail');
	expect(status('textContains', 'Agent: You: hi', 'You: ')).toBe('pass');
	expect(status('textContains', 'Agent: You:hi', 'You: ')).toBe('fail');
	for (const kind of ['textStartsWith', 'textContains'] as const) {
		expect(status(kind, 'anything', '')).toBe('invalid');
		expect(status(kind, 'any thing', ' ')).toBe('invalid');
	}
});

async function rendered(check: Record<string, unknown>, locked: unknown, body = LINE) {
	const { row, host } = renderedRow({ selector: 'li.chat-message', ...check }, locked, body);
	return (await checkPlainNodeRenderRow('u', row, host))?.verdict;
}

test('node render: the start or a part of a longer text is proven only when locked', async () => {
	const starts = { kind: 'textStartsWith', equals: 'You: ' };
	expect(await rendered(starts, 'You: ')).toBe('proven');
	expect(await rendered({ kind: 'textContains', equals: ': h' }, ': h')).toBe('proven');
	expect(await rendered({ kind: 'text', equals: 'You: ' }, 'You: ')).toBe('refused');
	expect(await rendered({ ...starts, equals: 'Agent: ' }, 'Agent: ')).toBe('refused');
	expect(await rendered(starts, 'You: ', LINE.replace(': ', ':'))).toBe('refused');
	expect(await rendered({ kind: 'textContains', equals: 'hi ' }, 'hi ')).toBe('refused');
	// The check may only pass against the very value the evidence locks.
	expect(await rendered({ ...starts, equals: 'You' }, 'You: ')).toBe('refused');
	expect(await rendered({ ...starts, equals: ' ' }, ' ')).toBe('not-expressible');
	expect(await rendered({ kind: 'textEndsWith', equals: 'hi' }, 'hi')).toBe('not-expressible');
});

let fx: FixtureSet;
let host: ReturnType<typeof fixtureHost>;
const UNIT = 'fixture.line';

beforeAll(() => {
	fx = writeFixtures({ 'Line.svelte': lineSource('You: '), 'Tight.svelte': lineSource('You:') });
	host = fixtureHost({ [UNIT]: [fx.file('Line.svelte'), fx.file('Tight.svelte')] });
});

afterAll(async () => {
	await host?.close();
	fx?.cleanup();
});

test('browser: fixture reads prove the start or a part of a text, and refuse when wrong', async () => {
	const run = (name: string, read: string, selector: string, expect = 'You: ') =>
		runBrowserLaneRow(host, UNIT, fixtureRow(fx.file(name), { read, selector, expect }, 'You: '));
	const verdict = async (...args: Parameters<typeof run>) => (await run(...args)).verdict;
	expect(await verdict('Line.svelte', 'textStartsWith', '.chat-message')).toBe('proven');
	expect(await verdict('Line.svelte', 'textContains', 'ol')).toBe('proven');
	expect(await verdict('Line.svelte', 'text', '.chat-message')).toBe('refused');
	expect(await verdict('Tight.svelte', 'textStartsWith', '.chat-message')).toBe('refused');
	expect(await verdict('Tight.svelte', 'textContains', 'ol')).toBe('refused');
	// A check that matches the page but is not the locked value is still refused.
	expect(await verdict('Line.svelte', 'textStartsWith', '.chat-message', 'You')).toBe('refused');
	const blank = fixtureRow(
		fx.file('Line.svelte'),
		{ read: 'textContains', selector: 'ol', expect: ' ' },
		' '
	);
	expect((await runBrowserLaneRow(host, UNIT, blank)).verdict).toBe('not-expressible');
	expect(fixtureToBrowserSpec(blank.fixture)).toMatchObject({
		ok: true,
		spec: { checks: [{ kind: 'textContains', equals: ' ' }] }
	});
}, 60_000);
