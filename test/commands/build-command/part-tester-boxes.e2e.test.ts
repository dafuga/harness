import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { missingTokenBlock } from '../../../src/commands/development-tooling/build-command/buildColourTokens';
import { withColourTokens } from '../../../src/commands/development-tooling/build-command/buildColourTokens';
import { lookBrief } from '../../../src/commands/development-tooling/build-command/buildLookBrief';
import { withLooks } from '../../../src/commands/development-tooling/build-command/buildPartLooks';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import type {
	DesignElement,
	PartRows
} from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { renderedCropBoxes } from '../../../src/commands/development-tooling/build-command/designCropCandidates';
import { pageLooks } from '../../../src/commands/development-tooling/build-command/designLook';
import { lookFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partLookChecks';
import { partSightScript } from '../../../src/commands/development-tooling/build-command/part-tester/partSightScript';
import { surfaceFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partSurface';
import type { PageSight } from '../../../src/commands/development-tooling/build-command/part-tester/partVisibility.types';
import { browserErrorCollector } from '../../support/browserTest';
import { viewSpecArtboard, viewSpecBuilt, viewSpecColours as colours } from './viewSpecFixture';

let browser: Browser;
let page: Page;
let script: string;
let contract: PartRows;
const errors = browserErrorCollector();
const desk = { width: 800, height: 600 };
const view = '800x600';
type InPage = { partTester: { sightPage(rows: object[], values: string[]): PageSight } };

const part = { name: 'Card', description: 'Card', usedBy: [], image: null };

beforeAll(async () => {
	script = await partSightScript();
	browser = await chromium.launch();
	const context = await browser.newContext({ viewport: desk });
	errors.watch(context);
	page = await context.newPage();
	await page.setContent(viewSpecArtboard);
	const elements = (await renderedCropBoxes(page)) as DesignElement[];
	const { looks } = await pageLooks(page, script);
	const visual = [{ name: 'Card', elementIds: ['e1'] }];
	const input = { main: [part], shared: [], data: [], visual, elements };
	[contract] = withLooks(buildPartRows(input), input, looks).parts;
}, 120_000);
afterAll(async () => {
	await errors.finish();
	await browser?.close();
});

/** A built part as the tester reads it, judged on the boxes and the marks of the contract. */
async function judged(html: string) {
	await page.setContent(`<!doctype html><html><body><div id="part">${html}</div></body></html>`);
	await page.evaluate(script);
	const sight = await page.evaluate(
		([wanted]) => (globalThis as unknown as InPage).partTester.sightPage(wanted, []),
		[contract.rows] as const
	);
	return [...surfaceFailures(contract, sight, view), ...lookFailures(contract, sight, view)];
}
const by = (failures: Awaited<ReturnType<typeof judged>>, row: string) =>
	failures.find((failure) => failure.row === row);

describe('the boxes an approved artboard paints around rows, read by script', () => {
	test('a bordered box holds its fill, each border side, its corners and its padding', () => {
		const box = (id: string) => contract.surfaces!.find((surface) => surface.id === id)!;
		expect(box('e11').style).toMatchObject({
			background: colours.white,
			border: { width: 1, line: 'solid', colour: colours.ask },
			radius: 8,
			padding: [12, 14, 12, 14]
		});
		expect(box('e14').style).toMatchObject({
			background: colours.white,
			border: { width: 1, line: 'dashed', colour: colours.line }
		});
		// The card is the part's own box: told once, as the part's style.
		expect(box('e1').style).toBeUndefined();
		expect(contract.style).toMatchObject({ id: 'e1', background: colours.card });
	});

	test('a box that only fills, or draws a line on one side, is a band behind its rows', () => {
		expect(contract.bands).toMatchObject([
			{ id: 'e3', rows: ['e4', 'e6'], style: { background: colours.head } },
			{
				...{ id: 'e7', rows: ['e8', 'e10'], ground: colours.white },
				style: { border: { top: { width: 1, line: 'solid', colour: colours.line } } }
			}
		]);
		expect(contract.bands![0].style!.border).toBeUndefined();
		expect(contract.bands![1].style!.background).toBeUndefined();
	});

	test('a character drawn as text between rows is a mark with its colour and size', () => {
		expect(contract.marks).toMatchObject([
			{ id: 'e5', value: '|', style: { colour: colours.mark, fontSize: 13, fontWeight: 700 } },
			{ id: 'e9', value: '|', style: { colour: colours.mark, fontSize: 13, fontWeight: 400 } }
		]);
		expect(contract.rows.map((row) => row.value)).not.toContain('|');
	});
});

describe('what the worker is told of the boxes and marks of a part', () => {
	test('the worker is told each of them in words', () => {
		const [told] = lookBrief(contract);
		expect(told).toContain(
			`- one box (e11) around the 2 rows from text "Approve" (e12) to text "Starts the build" (e13): `
		);
		expect(told).toContain(
			`background ${colours.white}, border 1px solid ${colours.ask}, radius 8px`
		);
		expect(told).toContain(`border 1px dashed ${colours.line}`);
		expect(told).toContain(
			`- a band (e7) behind the 2 rows from text "Answered" (e8) to text "None" (e10): `
		);
		expect(told).toContain(`border-top 1px solid ${colours.line}`);
		expect(told).toContain(
			`- the character "|" drawn as text 2 times (e5, e9): text ${colours.mark}`
		);
		expect(told).toContain('first between text "Case" (e4) and text "Retry" (e6)');
	});

	test('their colours are named for the worker, and one no token has stops the build', () => {
		const theme = {
			...{ '--hx-color-surface-card': colours.white, '--hx-color-surface-card-line': colours.line },
			...{ '--hx-color-primary-soft': colours.card, '--hx-color-text': 'rgb(26,35,48)' },
			...{ '--hx-color-text-muted': 'rgb(86,96,106)', '--hx-color-chip-rec': 'rgb(236,223,180)' },
			...{ '--hx-color-surface-head': colours.head, '--hx-color-line-faint': colours.mark }
		};
		const rows = { parts: [contract], page: [] };
		const named = withColourTokens(rows, theme).parts[0].colours!;
		const token = (use: string, colour: string) =>
			named.find((entry) => entry.use === use && entry.colour === colour)?.token;
		expect(token('background', colours.white)).toBe('--hx-color-surface-card');
		expect(token('border', colours.line)).toBe('--hx-color-surface-card-line');
		expect(token('background', colours.head)).toBe('--hx-color-surface-head');
		expect(token('text', colours.mark)).toBe('--hx-color-line-faint');
		// The yellow border of the recommended answer has no token within reach: no part may start.
		expect(missingTokenBlock(withColourTokens(rows, theme), 'Card')).toContain('border #d6c48a');
		const without = Object.fromEntries(
			Object.entries(theme).filter(([name]) => name !== '--hx-color-line-faint')
		);
		expect(missingTokenBlock(withColourTokens(rows, without), 'Card')).toContain('text #c9c4ac');
	});
});

describe('a built part judged on the boxes and marks of its contract', () => {
	test('the design drawn again passes', async () => {
		expect(await judged(viewSpecBuilt.right)).toEqual([]);
	});

	test('the rejected candidates fail on the box and the character a person sees', async () => {
		const failures = await judged(viewSpecBuilt.wrong);
		expect(by(failures, 'e11')).toMatchObject({ check: 'style' });
		expect(by(failures, 'e11')!.expected).toContain(`border 1px solid ${colours.ask}`);
		expect(by(failures, 'e11')!.expected).toContain('the box (e11) around "Approve"');
		expect(by(failures, 'e11')!.seen).toContain(`border 1px solid ${colours.line}`);
		expect(by(failures, 'e14')!.expected).toContain(`background ${colours.white}`);
		expect(by(failures, 'e14')!.seen).toContain(
			`no background of its own (${colours.card} shows through)`
		);
		expect(by(failures, 'e7')).toMatchObject({ check: 'style' });
		expect(by(failures, 'e7')!.expected).toContain(`border-top 1px solid ${colours.line}`);
		expect(by(failures, 'e7')!.expected).toContain('the band (e7) behind "Answered"');
		expect(by(failures, 'e7')!.seen).toContain('nothing painted behind these rows alone');
		expect(by(failures, 'e5')).toMatchObject({ check: 'look' });
		expect(by(failures, 'e5')!.expected).toContain('the character "|" drawn as text 2 times');
		expect(by(failures, 'e5')!.seen).toBe('"|" drawn 0 times; the part draws "/" 2 times');
		expect(failures.map((failure) => failure.row).sort()).toEqual(['e11', 'e14', 'e5', 'e7']);
	});

	test('the right character in another colour fails on its colour', async () => {
		const failures = await judged(viewSpecBuilt.dark);
		expect(failures).toHaveLength(1);
		expect(failures[0]).toMatchObject({ row: 'e5', check: 'style' });
		expect(failures[0].expected).toContain(`the character "|" in text colour ${colours.mark}`);
		expect(failures[0].seen).toBe('text colour rgb(26,35,48)');
	});
});
