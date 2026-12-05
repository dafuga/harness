import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { renderedCropBoxes } from '../../../src/commands/development-tooling/build-command/designCropCandidates';
import { partSightScript } from '../../../src/commands/development-tooling/build-command/part-tester/partSightScript';
import type { StyleFacts } from '../../../src/commands/development-tooling/build-command/part-tester/partStyle.types';

/* global document */
let browser: Browser;
let page: Page;
let script: string;

beforeAll(async () => {
	script = await partSightScript();
	browser = await chromium.launch();
	page = await (await browser.newContext({ viewport: { width: 800, height: 600 } })).newPage();
}, 120_000);
afterAll(() => browser?.close());

type Field = { name: string; placeholder?: string; focused?: true } | null;
interface Tester {
	sightPage(rows: unknown[], values: string[]): { rows: { ok: boolean; style?: StyleFacts }[] };
	designStyles(): (StyleFacts | null)[];
	designFields(): Field[];
}
const tester = () => (globalThis as unknown as { partTester: Tester }).partTester;

/** The Answer textarea of HubOtherAnswerDialog as its approved artboard styles it. */
const css = `:root{--primary:#755200;--muted:#6f7683}
textarea,input{display:block;width:300px;border:1px solid #e2c262;border-radius:10px;background:#fafcfe;outline:none}
.ringed{box-shadow:0 0 0 3px color-mix(in srgb, var(--primary) 16%, transparent)}
.onfocus:focus{box-shadow:0 0 0 3px color-mix(in srgb, var(--primary) 16%, transparent)}
.soft{box-shadow:0 2px 8px rgba(0,0,0,.2), inset 0 0 0 2px red}
::placeholder{color:var(--muted);opacity:1}
.faint::placeholder{color:#000;opacity:.5}
.loud:focus{outline:2px solid #2563eb}`;
const ring = { width: 3, colour: 'rgb(233,227,214)', solid: 'rgb(117,82,0)', share: 16 };

async function load(body: string) {
	const html = `<!doctype html><html><head><style>${css}</style></head><body><div id="part">${body}</div></body></html>`;
	await page.setContent(html);
	await page.addScriptTag({ content: script });
}

/** The style the tester reads of the one built field, found by its row. */
async function built(body: string, look: object = {}, value = 'Write your answer…') {
	await load(body);
	const row = { kind: 'control', role: 'textbox', value, look };
	const seen = await page.evaluate(
		([run, wanted]) => (new Function(`return (${run})()`)() as Tester).sightPage([wanted], []),
		[tester.toString(), row] as const
	);
	return seen.rows[0].style;
}

describe('what the tester reads of a built field', () => {
	const answer = '<textarea class="ringed" placeholder="Write your answer…"></textarea>';

	test('the colour of the placeholder it shows and the ring a spread shadow draws', async () => {
		expect(await built(answer)).toMatchObject({ placeholder: 'rgb(111,118,131)', ring });
	});

	test('a see-through placeholder is read as it looks on white', async () => {
		const faint = '<input class="faint" placeholder="Write your answer…" />';
		expect((await built(faint))?.placeholder).toBe('rgb(128,128,128)');
	});

	test('a field that holds a value shows no placeholder; a soft or inset shadow is no ring', async () => {
		const typed = '<textarea class="soft" aria-label="Write your answer…">Lemons</textarea>';
		const style = await built(typed);
		expect(style?.width).toBeGreaterThan(0);
		expect(style?.placeholder).toBeUndefined();
		expect(style?.ring).toBeUndefined();
	});

	test('a field the design draws focused is focused before it is read', async () => {
		const onFocus = '<textarea class="onfocus" placeholder="Write your answer…"></textarea>';
		expect((await built(onFocus))?.ring).toBeUndefined();
		expect((await built(onFocus, { focused: true }))?.ring).toEqual(ring);
		expect(await page.evaluate(() => document.activeElement?.localName)).toBe('textarea');
	});
});

describe('the outline of a built field', () => {
	const quiet = '<textarea class="onfocus" placeholder="Write your answer…"></textarea>';
	const loud = '<textarea class="onfocus loud" placeholder="Write your answer…"></textarea>';

	test('is read while the field holds the focus: none, or the one drawn around it', async () => {
		expect((await built(quiet))?.outline).toBeUndefined();
		expect((await built(quiet, { focused: true }))?.outline).toBe('none');
		expect((await built(loud, { focused: true }))?.outline).toBe('solid 2px rgb(37,99,235)');
	});
});

describe('what the contract stage reads of the fields of an approved artboard', () => {
	const board = `<div><textarea class="ringed" placeholder="Write your answer…" autofocus></textarea>
		<input type="search" placeholder="Search by ID or title" aria-label="Search items by ID or title" />
		<input type="password" aria-label="One-time code" /><button aria-label="Close">×</button></div>`;

	test('the placeholder colour and ring of each, as the tester reads a built one', async () => {
		await load(board);
		const styles = await page.evaluate((run) => {
			const read = new Function(`return (${run})()`)() as Tester;
			const part = document.querySelector('#part')!;
			const at = (el: Element) => [...document.body.querySelectorAll('*')].indexOf(el);
			return [...part.querySelectorAll('textarea,input')].map((el) => read.designStyles()[at(el)]);
		}, tester.toString());
		expect(styles[0]).toMatchObject({ placeholder: 'rgb(111,118,131)', ring });
		expect(styles[1]).toMatchObject({ placeholder: 'rgb(111,118,131)' });
		expect(styles[1]?.ring).toBeUndefined();
		expect(styles[2]?.placeholder).toBeUndefined();
	});

	test('its accessible name and its placeholder apart, and whether it holds the focus', async () => {
		// An artboard is read in a page of its own: only a new document takes its autofocus.
		const own = await (await browser.newContext()).newPage();
		await own.setContent(`<!doctype html><html><body>${board}</body></html>`);
		await own.addScriptTag({ content: script });
		const fields = await own.evaluate(
			(run) => (new Function(`return (${run})()`)() as Tester).designFields().filter(Boolean),
			tester.toString()
		);
		expect(fields).toEqual([
			{ name: 'Write your answer…', placeholder: 'Write your answer…', focused: true },
			{ name: 'Search items by ID or title', placeholder: 'Search by ID or title' },
			{ name: 'One-time code' }
		]);
	});
});

describe('the design tree a plan is made from', () => {
	test('names a field by its accessible name and keeps its placeholder apart', async () => {
		await page.setContent(`<!doctype html><html><head><style>${css}</style></head><body>
			<input type="search" placeholder="Search by ID or title" aria-label="Search items by ID or title" />
			<textarea placeholder="Write your answer…"></textarea>
			<input type="password" aria-label="One-time code" title="Six digits" /></body></html>`);
		const fields = (await renderedCropBoxes(page)).filter(({ tag }) => tag !== 'body');
		expect(fields.map(({ label, placeholder }) => [label, placeholder])).toEqual([
			['Search items by ID or title', 'Search by ID or title'],
			['Write your answer…', 'Write your answer…'],
			['One-time code', undefined]
		]);
	});
});
