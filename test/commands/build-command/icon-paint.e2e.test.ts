import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { pageLooks } from '../../../src/commands/development-tooling/build-command/designLook';
import { partSightScript } from '../../../src/commands/development-tooling/build-command/part-tester/partSightScript';
import { browserErrorCollector } from '../../support/browserTest';
import { builtBare, builtRight, iconArtboard, seen } from './iconPaintFixture';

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

interface Painted {
	colour?: string;
	size?: { width: number; height: number };
	tile?: object;
}

/** The icons a person sees in a built part, as the tester reads them. */
async function builtIcons(html: string): Promise<Painted[]> {
	await page.setContent(`<!doctype html><html><body><div id="part">${html}</div></body></html>`);
	await page.evaluate(script);
	return page.evaluate(
		() =>
			(
				globalThis as unknown as {
					partTester: { sightPage(rows: never[], values: never[]): { icons: Painted[] } };
				}
			).partTester.sightPage([], []).icons
	);
}

describe('an icon of the approved artboard, read by script', () => {
	test('its colour is the one a person sees, currentColor resolved, and its size is its own', async () => {
		await page.setContent(iconArtboard);
		const { looks } = await pageLooks(page, script);
		const icon = (id: string) => (looks.get(id) as { icon?: Painted }).icon;
		// Cause 1: the colour was never read. Cause 2: the size was the plan's rounded box only.
		expect(icon('e2')).toMatchObject({ colour: seen.green, size: { width: 18, height: 18 } });
		expect(icon('e7')).toMatchObject({ colour: seen.muted, size: { width: 14, height: 14 } });
		expect(icon('e13')).toMatchObject({ colour: seen.gold, size: { width: 18, height: 18 } });
		expect(icon('e16')).toMatchObject({ colour: seen.muted, size: { width: 16, height: 16 } });
		// The tile is an element of its own, and its style is read like any painted box.
		expect(looks.get('e12')?.style).toEqual({
			...{ width: 34, height: 34, background: seen.beige, radius: 8 }
		});
	});
});

describe('an icon of a built part, read by the tester', () => {
	test('its colour, its size and the box painted around it alone are seen', async () => {
		expect(await builtIcons(builtRight)).toMatchObject([
			{
				...{ colour: seen.gold, size: { width: 18, height: 18 } },
				tile: { width: 34, height: 34, background: seen.beige, radius: 8 }
			}
		]);
	});

	test('a bare icon in the colour of the text beside it is seen as that', async () => {
		const [bare] = await builtIcons(builtBare);
		expect(bare).toMatchObject({ colour: seen.ink, size: { width: 14, height: 14 } });
		expect(bare.tile).toBeUndefined();
	});
});
