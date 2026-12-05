import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { partSightScript } from '../../../src/commands/development-tooling/build-command/part-tester/partSightScript';
import type { Sighting } from '../../../src/commands/development-tooling/build-command/part-tester/partVisibility.types';
import { browserErrorCollector } from '../../support/browserTest';

let browser: Browser;
let page: Page;
let script: string;
const errors = browserErrorCollector();

beforeAll(async () => {
	script = await partSightScript();
	browser = await chromium.launch();
	const context = await browser.newContext({ viewport: { width: 800, height: 600 } });
	errors.watch(context);
	page = await context.newPage();
}, 120_000);
afterAll(async () => {
	await errors.finish();
	await browser?.close();
});

const tester = () => (globalThis as unknown as { partTester: unknown }).partTester;

async function sight(html: string, row: { kind: string; role?: string; value: string }) {
	await page.setContent(`<!doctype html><html><body><div id="part">${html}</div></body></html>`);
	await page.addScriptTag({ content: script });
	const seen = await page.evaluate(
		([run, wanted]) =>
			(
				new Function(`return (${run})()`)() as {
					sightPage(rows: unknown[], values: string[]): { rows: Sighting[] };
				}
			).sightPage([wanted], []),
		[tester.toString(), row] as const
	);
	return seen.rows[0];
}

const text = (html: string) => sight(html, { kind: 'text', value: 'Oat milk' });
const hiddenLabel =
	'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';

const visible = [
	['plain text', '<p>Oat milk</p>'],
	['text split across elements', '<p><b>Oat</b> <i>milk</i></p>'],
	[
		'a long name cut by an ellipsis',
		`<p style="width:40px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">Oat milk</p>`
	],
	[
		'below the fold of a scrolling area',
		'<div style="height:20px;overflow:auto"><p style="margin-top:200px">Oat milk</p></div>'
	],
	[
		'an absolute box outside a static clipping parent',
		'<div style="height:0;overflow:hidden"><p style="position:absolute">Oat milk</p></div>'
	],
	['the placeholder of a field', '<input placeholder="Oat milk" />']
];

const hidden = [
	['display: none', '<p style="display:none">Oat milk</p>', 'not laid out'],
	[
		'visibility: hidden above it',
		'<div style="visibility:hidden"><p>Oat milk</p></div>',
		'visibility: hidden'
	],
	[
		'the 1px visually-hidden pattern',
		`<span style="${hiddenLabel}">Oat milk</span>`,
		'clipped to 0x0 px'
	],
	[
		'a 1px box that hides its overflow',
		'<span style="position:absolute;width:1px;height:1px;overflow:hidden;white-space:nowrap">Oat milk</span>',
		'clipped to 1x1 px'
	],
	[
		'the old clip rectangle',
		'<span style="position:absolute;clip:rect(0 0 0 0)">Oat milk</span>',
		'clipped to 0x0 px'
	],
	[
		'a parent of no height that clips',
		'<div style="height:0;overflow:hidden"><p>Oat milk</p></div>',
		'clipped to'
	],
	['opacity 0 above it', '<div style="opacity:0"><p>Oat milk</p></div>', 'opacity 0'],
	[
		'a transparent colour',
		'<p style="color:rgba(0,0,0,0)">Oat milk</p>',
		'transparent text colour'
	],
	['font size 0', '<p style="font-size:0">Oat milk</p>', 'font size 0'],
	[
		'a box placed off the page',
		'<p style="position:absolute;left:-9999px">Oat milk</p>',
		'placed off the page'
	]
];

describe('what a person can see: the in-page visibility decision', () => {
	test.each(visible)('%s is visible', async (_name, html) => {
		expect(await text(html)).toMatchObject({ ok: true, seen: 'visible', count: 1 });
	});

	test.each(hidden)(
		'%s is not: the text is in the markup but hidden',
		async (_name, html, reason) => {
			const seen = await text(html);
			expect(seen.ok).toBe(false);
			expect(seen.seen).toContain('in the markup but hidden: ' + reason);
		}
	);
});

describe('what the decision is told apart from', () => {
	test('a text the page does not hold is told apart from a hidden one', async () => {
		expect(await text('<p>Oatmeal milkshake</p>')).toMatchObject({
			ok: false,
			seen: 'not in the page'
		});
	});

	test("Playwright's own isVisible calls the 1px label visible, so it cannot be the judge", async () => {
		expect((await text(`<span style="${hiddenLabel}">Oat milk</span>`)).ok).toBe(false);
		expect(await page.getByText('Oat milk').isVisible()).toBe(true);
	});
});

describe('what a field shows', () => {
	test('the value a checkbox, radio or slider holds is not a text a person sees', async () => {
		// A native checkbox holds the value "on": the no-text check read it as a caption.
		const on = { kind: 'text', value: 'on' };
		for (const type of ['checkbox', 'radio'])
			expect(await sight(`<input type="${type}" aria-label="Oat milk" />`, on)).toMatchObject({
				ok: false,
				seen: 'not in the page'
			});
		const half = await sight('<input type="range" value="50" />', { kind: 'text', value: '50' });
		expect(half.ok).toBe(false);
		expect((await sight('<input value="on" />', on)).ok).toBe(true);
	});
});

describe('controls by role and accessible name', () => {
	const checkbox = { kind: 'control', role: 'checkbox', value: 'Oat milk' };

	test('a checkbox named by its label is found, also when only its drawn label is visible', async () => {
		expect((await sight('<label><input type="checkbox" /> Oat milk</label>', checkbox)).ok).toBe(
			true
		);
		const drawn = `<label><input type="checkbox" style="${hiddenLabel}" /><span>Oat milk</span></label>`;
		expect((await sight(drawn, checkbox)).ok).toBe(true);
	});

	test('a span that only looks like a checkbox is not one', async () => {
		const fake = `<span class="tick"><span aria-hidden="true"></span><span style="${hiddenLabel}">Oat milk</span></span>`;
		expect(await sight(fake, checkbox)).toMatchObject({
			ok: false,
			seen: 'no control with that name; controls here: none'
		});
		const button = await sight('<button type="button">Oat milk</button>', checkbox);
		expect(button.seen).toBe('"Oat milk" is a button, not a checkbox');
	});

	test('a design link may be built as a button, and a hidden control is not reachable', async () => {
		const link = { kind: 'control', role: 'link', value: 'Edit list' };
		expect((await sight('<button type="button">Edit list</button>', link)).ok).toBe(true);
		expect((await sight('<a href="#edit" aria-label="Edit list">✎</a>', link)).ok).toBe(true);
		const hidden = await sight('<button style="display:none">Edit list</button>', link);
		expect(hidden.seen).toContain('the button is hidden: not laid out');
	});
});
