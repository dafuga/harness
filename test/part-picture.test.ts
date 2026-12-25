import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, expect, test } from 'vitest';
import {
	showWantedPart,
	takePartPicture
} from '../src/commands/development-tooling/factory-command/UIPlanFactory/partPicture';
import {
	findOver,
	hideFloating,
	markPainted
} from '../src/commands/development-tooling/factory-command/UIPlanFactory/partPictureDom';

const meta = { part: 'ListGroup', state: 'default', viewport: 'phone' };
let browser: Browser;
let page: Page;

beforeAll(async () => {
	browser = await chromium.launch({ headless: true });
	page = await browser.newPage({ viewport: { width: 390, height: 600 } });
}, 30_000);
afterAll(() => browser.close());

async function take(extra: string, height = 200, wrap = '') {
	await page.goto('about:blank');
	await page.setContent(
		`<body style="margin:0;background:#000"><div style="${wrap}"><div id="part" style="height:${height}px;background:#345"><p>Row</p></div></div>${extra}`
	);
	return takePartPicture(page, page.locator('#part'), meta);
}

const overlay = (style: string) =>
	`<div id="menu" style="${style};top:20px;left:40px;width:100px;height:40px;background:#f00">Menu</div>`;

test('a part with something drawn over it is refused, naming part and case', async () => {
	await expect(take(overlay('position:absolute'))).rejects.toThrow(
		'Picture refused for ListGroup (default, phone): #menu is drawn over it.'
	);
});

test('a part cut off by the box around it is refused, naming part and case', async () => {
	await expect(take('', 200, 'height:90px;overflow:hidden')).rejects.toThrow(
		/refused for ListGroup \(default, phone\): .*it is cut off by div/
	);
});

test('a floating bar or message is hidden for the picture and then put back', async () => {
	const clean = await take('');
	const covered = await take(overlay('position:fixed') + overlay('position:absolute;z-index:6'));
	expect(covered!.bytes.equals(clean!.bytes)).toBe(true);
	expect(await page.locator('#menu').first().getAttribute('style')).not.toContain('opacity');
});

test('the window grows to the height of a tall part and is restored', async () => {
	const taken = await take('', 1500);
	expect(taken!.box.height).toBe(1500);
	expect(page.viewportSize()).toEqual({ width: 390, height: 600 });
});

test('what lies under a rounded corner is not drawn over the part', async () => {
	await page.setContent(
		'<body style="margin:0"><p style="margin:0">Behind behind</p><div id="part" style="position:absolute;top:0;left:0;width:200px;height:100px;border-radius:40px;background:#345"></div>'
	);
	await expect(takePartPicture(page, page.locator('#part'), meta)).resolves.toBeTruthy();
});

/** Puts a fresh copy of the control back each time it is hidden, as a redrawing page does. */
const redraws = (times: number) =>
	`<script>let left = ${times}; const menu = document.querySelector('#menu'); menu.dataset.first = menu.getAttribute('style'); const watch = () => new MutationObserver((_, o) => { o.disconnect(); if (!left--) return; const old = document.querySelector('#menu'); const next = old.cloneNode(true); next.removeAttribute('style'); next.setAttribute('style', old.dataset.first); next.removeAttribute('data-picture-style'); old.replaceWith(next); watch(); }).observe(document.querySelector('#menu'), { attributes: true }); watch();</script>`;

test('a control drawn again after being hidden is kept out of the picture', async () => {
	const clean = await take('');
	const taken = await take(overlay('position:fixed') + redraws(1));
	expect(taken!.bytes.equals(clean!.bytes)).toBe(true);
});

test('a control that will not stay hidden refuses the picture', async () => {
	await expect(take(overlay('position:fixed') + redraws(100))).rejects.toThrow(
		'Picture refused for ListGroup (default, phone): something that is redrawn is drawn over it.'
	);
});

test('a part left a fraction under a footer by scroll rounding is scrolled fully clear', async () => {
	await page.goto('about:blank');
	await page.setContent(
		'<body style="margin:0"><div style="height:400px;overflow-y:auto"><div style="height:500.4px"></div>' +
			'<div id="part" style="height:200px;background:#0a0"></div><div style="height:300px"></div></div>' +
			'<div style="height:60px;background:#f00"></div></body>'
	);
	const taken = await takePartPicture(page, page.locator('#part'), meta);
	expect(taken).not.toBeNull();
});

test('a control the page shows again after it was hidden is hidden once more', async () => {
	const clean = await take('');
	const reshows = `<script>const menu = document.querySelector('#menu'); const watch = new MutationObserver(() => { if (menu.style.opacity !== '0') return; watch.disconnect(); menu.style.opacity = '1'; }); watch.observe(menu, { attributes: true });</script>`;
	const taken = await take(overlay('position:fixed') + reshows);
	expect(taken!.bytes.equals(clean!.bytes)).toBe(true);
});

test('a message replaced between being found and being hidden is looked at again', async () => {
	await page.goto('about:blank');
	await page.setContent(
		'<body style="margin:0"><div id="part" style="height:200px;background:#345"></div>' +
			overlay('position:fixed')
	);
	const part = page.locator('#part');
	await part.evaluate(markPainted);
	await part.evaluate(findOver);
	await page.evaluate(() => {
		const old = globalThis.document.querySelector('#menu')!;
		old.replaceWith(old.cloneNode(true));
	});
	expect(await part.evaluate(hideFloating)).toEqual({ names: [], hidden: 1 });
});

test('a design-only part a scene names is shown, and other design-only things are not', async () => {
	await page.goto('about:blank');
	await page.setContent(
		'<style>[data-design-only]:not([data-design-only="false"]){display:none}</style>' +
			'<div data-m="PartInspectorSheet" data-design-only>Sheet</div><div data-m="Other" data-design-only>Note</div>'
	);
	await showWantedPart(page, 'PartInspectorSheet');
	await expect(page.locator('[data-m="PartInspectorSheet"]').isVisible()).resolves.toBe(true);
	await expect(page.locator('[data-m="Other"]').isVisible()).resolves.toBe(false);
});
