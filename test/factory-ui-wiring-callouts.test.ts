import { test, expect } from 'vitest';
import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { Browser, Page } from '@playwright/test';
import { withTempRepo } from './support/temporary';
import {
	emptyHtml,
	fluoraArtboards,
	fluoraDom,
	fluoraHtml,
	fluoraSelectors,
	fluoraShared,
	nudgeDom,
	nudgeHtml,
	writeFixtureFactory
} from './support/fixtures/ui-wiring-callouts.fixture';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { mediaFacts } from '../src/utils/verification-evidence/mediaFacts';
import inputs from '../output/built-factories/UIPlanFactory/plan-ui-mock.inputs.json';

async function measureDesignBoxes(browser: Browser) {
	const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
	try {
		await page.setContent(fluoraHtml, { waitUntil: 'load' });
		return await page.locator(':root').evaluate((rootEl, selectors) => {
			const doc = rootEl.ownerDocument;
			const view = doc.defaultView!;
			return Object.fromEntries(
				selectors.map((sel) => {
					const r = doc.querySelector(sel)!.getBoundingClientRect();
					return [
						sel,
						{
							x: Math.round(r.left + view.scrollX),
							y: Math.round(r.top + view.scrollY),
							width: Math.round(r.width),
							height: Math.round(r.height)
						}
					];
				})
			);
		}, fluoraSelectors);
	} finally {
		await page.close();
	}
}

function assertCalloutGeometry(
	nodes: Array<{
		selector: string;
		missing: boolean;
		stroke: string | null | undefined;
		badge: { cx: number; cy: number; r: number };
		box: { x: number; y: number; width: number; height: number };
	}>,
	realBoxes: Record<string, { x: number; y: number; width: number; height: number }>
) {
	expect(nodes).toHaveLength(6);
	for (const node of nodes) {
		const exp = realBoxes[node.selector];
		expect(Math.abs(node.box.x - exp.x)).toBeLessThanOrEqual(2);
		expect(Math.abs(node.box.y - exp.y)).toBeLessThanOrEqual(2);
		expect(Math.abs(node.box.width - exp.width)).toBeLessThanOrEqual(2);
		expect(Math.abs(node.box.height - exp.height)).toBeLessThanOrEqual(2);
		const nx = Math.min(Math.max(node.badge.cx, node.box.x), node.box.x + node.box.width);
		const ny = Math.min(Math.max(node.badge.cy, node.box.y), node.box.y + node.box.height);
		expect(Math.hypot(node.badge.cx - nx, node.badge.cy - ny)).toBeGreaterThanOrEqual(node.badge.r);
	}
	expect(nodes.find((n) => n.selector === '#water-btn')?.stroke).toBe('#00746f');
	expect(nodes.find((n) => n.selector === '#snooze-alert-btn')).toMatchObject({
		missing: true,
		stroke: '#d97706'
	});
}

async function assertLegendWidths(page: Page, width: number) {
	await page.setViewportSize({ width, height: 900 });
	const legends = page.locator('[data-callout-legend]');
	if (process.env.TAKE_SCREENSHOT === 'true') {
		await page.evaluate(async () => {
			await document.fonts.ready;
			await Promise.all(Array.from(document.images, (image) => image.decode()));
		});
		await legends.first().scrollIntoViewIfNeeded();
		await page.screenshot({ path: join(process.env.SCREENSHOT_DIR ?? '.', `legend-${width}.png`) });
	}
	const overflow = await legends.evaluateAll((tables) =>
		tables.map((table) => table.scrollWidth - table.parentElement!.clientWidth)
	);
	expect(Math.max(...overflow)).toBeLessThanOrEqual(0);
	expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(width);
}

async function assertSheetCallouts(browser: Browser, sheetPath: string) {
	const realBoxes = await measureDesignBoxes(browser);
	const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
	try {
		await page.goto(pathToFileURL(sheetPath).href);
		expect(await page.locator('[data-plan-model]').innerText()).toContain(
			'claude-sonnet-4-6:medium'
		);
		const desktopView = page.locator(
			'[data-annotated-view][data-view-scope="page"][data-view-viewport="desktop"]'
		);
		const nodes = await desktopView.locator('g[data-callout-index]').evaluateAll((els) =>
			els.map((el) => ({
				selector: el.getAttribute('data-callout-selector')!,
				missing: el.getAttribute('data-callout-missing') === 'true',
				stroke: el.querySelector('rect')?.getAttribute('stroke'),
				badge: {
					cx: Number(el.getAttribute('data-badge-cx')),
					cy: Number(el.getAttribute('data-badge-cy')),
					r: Number(el.getAttribute('data-badge-r'))
				},
				box: {
					x: Number(el.getAttribute('data-box-x')),
					y: Number(el.getAttribute('data-box-y')),
					width: Number(el.getAttribute('data-box-w')),
					height: Number(el.getAttribute('data-box-h'))
				}
			}))
		);
		assertCalloutGeometry(nodes, realBoxes);
		const layout = await desktopView.evaluate((viewEl) => {
			const canvas = viewEl.querySelector('[data-callout-canvas]')!.getBoundingClientRect();
			const legend = viewEl.querySelector('[data-callout-legend]')!.getBoundingClientRect();
			return { canvasW: canvas.width, canvasBottom: canvas.bottom, legendTop: legend.top };
		});
		expect(layout.canvasW).toBeGreaterThanOrEqual(1100);
		expect(layout.legendTop).toBeGreaterThanOrEqual(layout.canvasBottom - 2);
		const legendText = await desktopView.locator('[data-callout-legend]').innerText();
		expect(legendText).toContain('FluoraPlantFactory.water-plant');
		expect(legendText).toContain('Missing');
		expect(await page.locator('[data-state-thumb="empty"]').count()).toBe(1);
		expect(await page.locator('[data-state-thumb="loading"]').count()).toBe(0);
		for (const width of [1440, 768, 390]) await assertLegendWidths(page, width);
	} finally {
		await page.close();
	}
}

const fluoraPlanInputs = {
	...inputs,
	kind: 'page',
	'target name': 'FluoraPlantCare',
	planModel: 'claude-sonnet-4-6:medium',
	designArtboards: fluoraArtboards,
	stateArtboards: [{ name: 'FluoraPlantCare — empty', state: 'empty', html: emptyHtml }],
	'plan-shared output': fluoraShared,
	domElements: fluoraDom
};

test('UIPlanFactory captures DOM callouts per page and component across desktop, tablet, and phone with amber missing factories, model, and state thumbnails', async () =>
	withTempRepo(async ({ root }) => {
		writeFixtureFactory(
			root,
			'FluoraPlantFactory',
			{
				id: 'water-plant',
				inputs: ['waterPlant', 'openGuide'],
				outputs: ['plantName', 'moistureLevel']
			},
			'executeWaterPlant'
		);
		const run = await runFactory('UIPlanFactory', {
			uiProjectRoot: root,
			inputs: fluoraPlanInputs,
			flow: 'plan-ui-mock',
			mock: true,
			env: {},
			outDir: join(root, 'artifacts'),
			sleep: async () => {}
		});
		expect(run.status).toBe('passed');
		expect(run.uiWiring?.model).toBe('claude-sonnet-4-6:medium');
		expect(existsSync(run.uiWiring!.sheetPng!)).toBe(true);
		expect(mediaFacts(readFileSync(run.uiWiring!.sheetPng!), 'image/png')).toMatchObject({
			kind: 'image',
			width: 1440
		});
		const planJson = JSON.parse(readFileSync(join(root, 'artifacts', 'plan.json'), 'utf8'));
		const views = planJson.uiWiring.views as Array<{ scope: string; viewport: string }>;
		expect(views.filter((v) => v.scope === 'page').map((v) => v.viewport)).toEqual([
			'desktop',
			'tablet',
			'phone'
		]);
		expect(views.filter((v) => v.scope === 'component').length).toBeGreaterThanOrEqual(6);
		const browser = await (await loadChromium(process.cwd())).launch();
		try {
			await assertSheetCallouts(browser, run.uiWiring!.sheet);
		} finally {
			await browser.close();
		}
	}));

test('UIPlanFactory renders standalone Nudge component views at desktop, tablet, and phone and records plan model', async () =>
	withTempRepo(async ({ root }) => {
		writeFixtureFactory(
			root,
			'NudgeFactory',
			{ id: 'snooze-nudge', inputs: ['snooze'], outputs: ['nextFireAt'] },
			'executeSnoozeNudge'
		);
		const run = await runFactory('UIPlanFactory', {
			uiProjectRoot: root,
			inputs: {
				...inputs,
				kind: 'component',
				'target name': 'NudgeBanner',
				designArtboards: [{ name: 'NudgeBanner', html: nudgeHtml }],
				domElements: nudgeDom
			},
			flow: 'plan-ui-mock',
			mock: true,
			env: {},
			outDir: join(root, 'artifacts'),
			sleep: async () => {}
		});
		expect(run.status).toBe('passed');
		expect(run.uiWiring?.model).toBeTruthy();
		const planJson = JSON.parse(readFileSync(join(root, 'artifacts', 'plan.json'), 'utf8'));
		const views = planJson.uiWiring.views as Array<{
			scope: string;
			viewport: string;
			callouts: unknown[];
		}>;
		expect(views.map((v) => `${v.scope}:${v.viewport}`)).toEqual([
			'component:desktop',
			'component:tablet',
			'component:phone'
		]);
		for (const v of views) expect(v.callouts).toHaveLength(3);
	}));
