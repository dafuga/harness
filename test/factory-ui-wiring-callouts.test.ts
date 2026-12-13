import { test, expect } from 'vitest';
import { dirname, join } from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { Browser } from '@playwright/test';
import { withTempRepo } from './support/temporary';
import {
	emptyHtml,
	fluoraDom,
	fluoraHtml,
	fluoraSelectors,
	nudgeHtml
} from './support/fixtures/ui-wiring-callouts.fixture';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { mediaFacts } from '../src/utils/verification-evidence/mediaFacts';
import inputs from '../output/built-factories/UIPlanFactory/plan-ui-mock.inputs.json';

function write(root: string, file: string, content: string) {
	const full = join(root, file);
	mkdirSync(dirname(full), { recursive: true });
	writeFileSync(full, content);
}

function writeFactory(
	root: string,
	name: string,
	step: { id: string; inputs: string[]; outputs: string[] },
	fnName: string
) {
	write(root, `designs/factories/${name}/factory.json`, JSON.stringify({ name, steps: [step] }));
	write(
		root,
		`output/built-factories/${name}/steps/${step.id}/${step.id}.ts`,
		`export async function ${fnName}(){return {}}`
	);
}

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
				box: {
					x: Number(el.getAttribute('data-box-x')),
					y: Number(el.getAttribute('data-box-y')),
					width: Number(el.getAttribute('data-box-w')),
					height: Number(el.getAttribute('data-box-h'))
				}
			}))
		);
		expect(nodes).toHaveLength(6);
		for (const node of nodes) {
			const exp = realBoxes[node.selector];
			expect(Math.abs(node.box.x - exp.x)).toBeLessThanOrEqual(2);
			expect(Math.abs(node.box.y - exp.y)).toBeLessThanOrEqual(2);
			expect(Math.abs(node.box.width - exp.width)).toBeLessThanOrEqual(2);
			expect(Math.abs(node.box.height - exp.height)).toBeLessThanOrEqual(2);
		}
		expect(nodes.find((n) => n.selector === '#water-btn')?.stroke).toBe('#00746f');
		expect(nodes.find((n) => n.selector === '#snooze-alert-btn')).toMatchObject({
			missing: true,
			stroke: '#d97706'
		});
		const legendText = await desktopView.locator('[data-callout-legend]').innerText();
		expect(legendText).toContain('FluoraPlantFactory.water-plant');
		expect(legendText).toContain('Missing');
		expect(await page.locator('[data-state-thumb="empty"]').count()).toBe(1);
		expect(await page.locator('[data-state-thumb="loading"]').count()).toBe(0);
		for (const w of [1440, 768, 390]) {
			await page.setViewportSize({ width: w, height: 900 });
			expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(w);
		}
	} finally {
		await page.close();
	}
}

const fluoraPlanInputs = {
	...inputs,
	kind: 'page',
	'target name': 'FluoraPlantCare',
	planModel: 'claude-sonnet-4-6:medium',
	designArtboards: [
		{ name: 'FluoraPlantCare desktop', html: fluoraHtml, viewport: 'desktop' },
		{ name: 'FluoraPlantCare tablet', html: fluoraHtml, viewport: 'tablet' },
		{ name: 'FluoraPlantCare phone', html: fluoraHtml, viewport: 'phone' }
	],
	stateArtboards: [{ name: 'FluoraPlantCare — empty', state: 'empty', html: emptyHtml }],
	'plan-shared output': [
		{ name: 'PlantMoistureCard', path: 'src/components/PlantMoistureCard.svelte' },
		{ name: 'SoilAlertBanner', path: 'src/components/SoilAlertBanner.svelte' }
	],
	domElements: fluoraDom
};

test('UIPlanFactory captures DOM callouts per page and component across desktop, tablet, and phone with amber missing factories, model, and state thumbnails', async () =>
	withTempRepo(async ({ root }) => {
		writeFactory(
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
		writeFactory(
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
				domElements: [
					{ tag: 'span', selector: '#next-fire', field: 'nextFireAt' },
					{ tag: 'button', selector: '#snooze', label: 'Snooze' },
					{ tag: 'button', selector: '#dismiss', label: 'Dismiss' }
				]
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
