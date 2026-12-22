import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { takePartPicture } from '../src/commands/development-tooling/factory-command/UIPlanFactory/partPicture';

const meta = { part: 'ListGroup', state: 'default', viewport: 'phone' };
let browser: Browser;
let page: Page;

beforeAll(async () => {
	browser = await chromium.launch({ headless: true });
	page = await browser.newPage({ viewport: { width: 390, height: 600 } });
}, 30_000);
afterAll(() => browser.close());

async function take(extra: string, height = 200, wrap = '') {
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
	const covered = await take(overlay('position:fixed') + overlay('position:fixed;z-index:2'));
	expect(covered!.bytes.equals(clean!.bytes)).toBe(true);
	expect(await page.locator('#menu').first().getAttribute('style')).not.toContain('opacity');
});

test('the window grows to the height of a tall part and is restored', async () => {
	const taken = await take('', 1500);
	expect(taken!.box.height).toBe(1500);
	expect(page.viewportSize()).toEqual({ width: 390, height: 600 });
});
