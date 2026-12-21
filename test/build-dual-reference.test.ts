import { join } from 'node:path';
import { PNG } from 'pngjs';
import { expect, test } from 'vitest';
import {
	approveBuildReference,
	compareDualReferences
} from '../src/commands/development-tooling/factory-command/factoryRunUiDualReference';
import { DEFAULT_DESIGN_MATCH_TARGET } from '../src/commands/development-tooling/factory-command/factoryRunUiDesignMatchConfig';
import { buildInstructions } from '../src/commands/development-tooling/factory-command/uiWiringInstructions';
import { isDesignModeUrl } from '../src/commands/planning-collaboration/design-command/prototypeComparisonMode';
import { sha256Hex } from '../src/commands/planning-collaboration/design-command/prototypeReferenceCropsSchema';
import { revision } from '../src/commands/planning-collaboration/design-command/prototypeSchema';
import { prototypeHtml } from '../src/commands/planning-collaboration/design-command/prototypeView';
import { withTempDir } from './support/temporary';

function solidPng(width: number, height: number, rgb: [number, number, number]): Buffer {
	const png = new PNG({ width, height });
	for (let i = 0; i < png.data.length; i += 4) {
		png.data[i] = rgb[0];
		png.data[i + 1] = rgb[1];
		png.data[i + 2] = rgb[2];
		png.data[i + 3] = 255;
	}
	return PNG.sync.write(png);
}

function paintStrip(source: Buffer, rows: number, rgb: [number, number, number]): Buffer {
	const png = PNG.sync.read(source);
	for (let y = 0; y < Math.min(rows, png.height); y++) {
		for (let x = 0; x < png.width; x++) {
			const i = (y * png.width + x) * 4;
			png.data[i] = rgb[0];
			png.data[i + 1] = rgb[1];
			png.data[i + 2] = rgb[2];
		}
	}
	return PNG.sync.write(png);
}

function makeLink(ref: Buffer) {
	return {
		id: 'page-TasksPage-default-phone',
		state: 'default',
		viewport: 'phone' as const,
		file: 'reference-crops/page-TasksPage-default-phone.png',
		sha256: sha256Hex(ref),
		width: 100,
		height: 100,
		crop: { x: 0, y: 0, width: 100, height: 100, selector: 'viewport', method: 'viewport' as const }
	};
}

test('default design-match target is 90% and instructions exclude data-design-only sections', () => {
	expect(DEFAULT_DESIGN_MATCH_TARGET).toBe(90);
	const prompt = buildInstructions(
		{
			version: 1,
			kind: 'page',
			target: 'Tasks',
			bindings: [],
			inventory: [],
			states: [],
			issues: []
		},
		false,
		[{ id: 'page-TasksPage-default-phone' }]
	);
	expect(prompt).toContain('data-design-only');
	expect(prompt).toContain('How this page is made');
});

function dualCheck(
	root: string,
	link: ReturnType<typeof makeLink>,
	prototypePng: Buffer,
	actualPng: Buffer
) {
	return compareDualReferences({
		root,
		link,
		prototypePng,
		actualPng,
		targetPercent: DEFAULT_DESIGN_MATCH_TARGET,
		buildRefDir: join(root, 'output/build-references')
	});
}

test('dual references: same capture checks prototype design % and strict build-reference regression', async () => {
	await withTempDir('dual-ref-', async (root) => {
		const prototypePng = solidPng(100, 100, [20, 20, 24]);
		const builtV1 = paintStrip(prototypePng, 6, [34, 34, 38]);
		const builtV2 = paintStrip(prototypePng, 8, [34, 34, 38]);
		const link = makeLink(prototypePng);
		const buildRefDir = join(root, 'output/build-references');

		const initial = dualCheck(root, link, prototypePng, builtV1);
		expect(initial.prototypeComparison.exactMatchPercent).toBe(94);
		expect(initial.prototypeComparison.matchPercent).toBeGreaterThanOrEqual(90);
		expect(initial.prototypeComparison.passed).toBe(true);
		expect(initial.buildReference.status).toBe('unapproved-initial');

		const v1 = approveBuildReference({
			root,
			link,
			actualPng: builtV1,
			prototypePng,
			approvedBy: 'Daniel',
			targetPercent: DEFAULT_DESIGN_MATCH_TARGET,
			buildRefDir
		});
		expect(v1.entry.designMatchPercent).toBe(initial.prototypeComparison.matchPercent);
		expect(dualCheck(root, link, prototypePng, builtV1).buildReference.regressionPassed).toBe(true);

		const regressed = dualCheck(root, link, prototypePng, builtV2);
		expect(regressed.prototypeComparison.exactMatchPercent).toBe(92);
		expect(regressed.prototypeComparison.matchPercent).toBeGreaterThanOrEqual(90);
		expect(regressed.buildReference.status).toBe('regressed');
		expect(regressed.buildReference.regressionPassed).toBe(false);

		const v2 = approveBuildReference({
			root,
			link,
			actualPng: builtV2,
			prototypePng,
			approvedBy: 'Daniel',
			targetPercent: DEFAULT_DESIGN_MATCH_TARGET,
			buildRefDir
		});
		expect(v2.entry.designMatchPercent).toBe(regressed.prototypeComparison.matchPercent);
		expect(dualCheck(root, link, prototypePng, builtV2).buildReference.regressionPassed).toBe(true);
	});
});

function sampleProtoHtml(): string {
	const part = {
		name: 'TaskCard',
		responsibility: 'Show one task',
		inputs: 'task',
		outputs: 'select',
		errors: 'Retry',
		reads: 'tasks',
		writes: 'none',
		recommendation: 'Reuse',
		sources: []
	};
	const data = {
		version: 1 as const,
		parent: null,
		model: 'gpt-6.1-terra',
		planner: 'muse-ember-1.1',
		changedPageIds: ['tasks'],
		design: {
			title: 'Harness Hub',
			pages: [
				{
					id: 'tasks',
					title: 'Tasks',
					subtitle: 'Active work',
					layout: 'board' as const,
					sections: [
						{
							title: 'Open',
							records: [
								{ title: 'Item', project: 'Hub', meta: 'Open', detail: 'Details', action: 'Done' }
							]
						}
					]
				}
			]
		},
		plans: { tasks: { components: [part], app: [], server: [], evidence: [] } }
	};
	return prototypeHtml({ ...data, revision: revision(data) });
}

test('generated prototypes hide design-only parts by default and show them only with ?design=1 or #design', async () => {
	expect(isDesignModeUrl('', '')).toBe(false);
	expect(isDesignModeUrl('?design=1', '')).toBe(true);
	expect(isDesignModeUrl('', '#design')).toBe(true);
	const html = sampleProtoHtml();
	const { chromium } = await import('@playwright/test');
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
		await page.route('https://prototype.local/**', (route) =>
			route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
		);
		await page.goto('https://prototype.local/');
		expect(await page.locator('#toggle').isVisible()).toBe(false);
		expect(await page.locator('#state').isVisible()).toBe(false);
		expect(await page.locator('#comment').isVisible()).toBe(false);
		expect(await page.locator('aside small[data-design-only="true"]').isVisible()).toBe(false);

		await page.goto('https://prototype.local/?design=1');
		expect(await page.locator('#toggle').isVisible()).toBe(true);
		expect(await page.locator('#state').isVisible()).toBe(true);
		expect(await page.locator('aside small[data-design-only="true"]').isVisible()).toBe(true);

		await page.goto('https://prototype.local/#design');
		expect(await page.locator('#toggle').isVisible()).toBe(true);
		expect(await page.locator('#comment').isVisible()).toBe(true);
	} finally {
		await browser.close();
	}
}, 30_000);
