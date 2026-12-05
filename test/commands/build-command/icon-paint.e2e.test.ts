import { chromium, type Browser, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { fixBuildJudge } from '../../../src/commands/development-tooling/build-command/buildJudge';
import { pageLooks } from '../../../src/commands/development-tooling/build-command/designLook';
import type { PartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { lookFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partLookChecks';
import { partSightScript } from '../../../src/commands/development-tooling/build-command/part-tester/partSightScript';
import type { PageSight } from '../../../src/commands/development-tooling/build-command/part-tester/partVisibility.types';
import { browserErrorCollector } from '../../support/browserTest';
import { builtBare, builtRight, iconArtboard, seen } from './iconPaintFixture';
import { planLookArtboard } from './partLookFixture';
import { partTesterWorkspace, realPlanFolder } from './partTesterFixture';
import { brandSheet, brandTheme } from './partTokenFixture';
import {
	markAsRect,
	markAsSpan,
	markBlue,
	markFaint,
	markInTextColour,
	markPaint,
	painted,
	unfilled
} from './svgFillFixture';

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

/** The paint row of the sidebar's brand mark, judged on a built part as the tester reads it. */
async function markJudged(html: string): Promise<string[][]> {
	await page.setContent(`<!doctype html><html><body><div id="part">${html}</div></body></html>`);
	await page.evaluate(script);
	const sight = await page.evaluate(() =>
		(
			globalThis as unknown as { partTester: { sightPage(rows: never[], values: never[]): object } }
		).partTester.sightPage([], [])
	);
	const rows = { part: 'Sidebar', rows: [], paints: [markPaint] } as unknown as PartRows;
	return lookFailures(rows, sight as PageSight, '1440x640').map((failure) => [
		failure.row,
		failure.seen
	]);
}

describe('a colour the design paints, filled by an svg shape in the built part', () => {
	test('a rect filled with the colour satisfies the paint row, as a CSS background does', async () => {
		// Item 4gb3aq, row e3: the design's span and the shared Sidebar's rect are one yellow mark.
		expect(await markJudged(markAsSpan)).toEqual([]);
		expect(await markJudged(markAsRect)).toEqual([]);
	});

	test('a fill given as currentColor is the text colour where the shape stands', async () => {
		expect(await markJudged(markInTextColour)).toEqual([]);
	});

	test('a shape filled with another colour still fails, and its colour is the one seen', async () => {
		expect(await markJudged(markBlue)).toEqual([['e3', `painted here: ${painted.blue}`]]);
		// Fill-opacity is part of the fill: half of it on white is a paler colour, not the gold.
		expect(await markJudged(markFaint)).toEqual([['e3', `painted here: ${painted.faint}`]]);
	});

	test.each(Object.entries(unfilled))('%s paints no colour', async (_name, html) => {
		expect(await markJudged(html)).toEqual([['e3', 'no colour painted']]);
	});
});

describe('what a worker is told of a mark drawn in several colours', () => {
	test('its brief names every colour role the crop draws, the further ones too', async () => {
		const workspace = await partTesterWorkspace();
		try {
			const design = { phone: false, theme: brandTheme };
			const plan = await planLookArtboard(workspace.root, design, brandSheet);
			const { PATH, HOME, TMPDIR, LD_LIBRARY_PATH } = process.env;
			await fixBuildJudge(workspace.root, plan, { PATH, HOME, TMPDIR, LD_LIBRARY_PATH });
			const file = join(workspace.root, realPlanFolder, 'part-facts/brand-mark.md');
			const facts = readFileSync(file, 'utf8');
			expect(facts).toContain(
				'- icon: var(--hx-color-text) = #0d1a26\n- icon: var(--hx-color-primary-fill) = #f3c33b'
			);
			expect(facts).toContain(
				'colour var(--hx-color-text) = #0d1a26, other shapes in var(--hx-color-primary-fill) = #f3c33b'
			);
			// A colour no token holds is the asset's own; an open line's black fill is no colour.
			expect(facts).not.toMatch(/#c800ff|#000000|rgb\((?:200,0,255|0,0,0)\)/);
		} finally {
			workspace.remove();
		}
	}, 120_000);
});
