import type { Browser, Page } from '@playwright/test';
import { dirname, join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';

export const fluoraHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Fluora Plant Care</title><style>
*{box-sizing:border-box;margin:0;padding:0}
body{font:15px/1.4 system-ui;background:#f4f7f2;color:#1b2a1f;padding:24px}
header{display:flex;justify-content:space-between;align-items:center;margin-bottom:20px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px}
.card{background:#fff;border:1px solid #d5e2d0;border-radius:12px;padding:16px;display:flex;flex-direction:column;gap:10px}
button,a{display:inline-flex;align-items:center;padding:8px 14px;border-radius:8px;border:1px solid #2d6a4f;background:#2d6a4f;color:#fff;text-decoration:none;font-size:14px}
</style></head><body>
<header><h1 id="plant-title" data-field="plantName">Monstera Deliciosa</h1><a id="care-guide-link" href="#guide" data-action="onOpenGuide">Care guide</a></header>
<main class="grid">
<section class="card" data-component="PlantMoistureCard"><span id="moisture-value" data-field="moistureLevel">64% moisture</span><button id="water-btn" type="button" data-action="onWaterPlant">Water plant</button></section>
<section class="card" data-component="SoilAlertBanner"><p id="soil-alert" data-field="soilAlert">Soil dry in 2 days</p><button id="snooze-alert-btn" type="button" data-action="onSnoozeAlert">Snooze alert</button></section>
</main></body></html>`;

export const emptyHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
body{margin:0;padding:24px;font:15px system-ui;background:#f4f7f2;color:#1b2a1f}
.empty{background:#fff;border:1px dashed #94a3b8;border-radius:12px;padding:20px;text-align:center}
</style></head><body><div class="empty"><h2>No plants yet</h2><p>Add your first plant.</p></div></body></html>`;

export const nudgeHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
body{margin:0;padding:16px;font:14px system-ui;background:#f7f8fa}
.nudge{background:#fff;border:1px solid #d5dbe3;border-radius:10px;padding:14px;display:flex;gap:12px;align-items:center}
button{padding:6px 12px;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#fff}
</style></head><body><div class="nudge"><span id="next-fire">Tomorrow 09:00</span><button id="snooze" type="button">Snooze</button><button id="dismiss" type="button">Dismiss</button></div></body></html>`;

export const fluoraSelectors = [
	'#plant-title',
	'#care-guide-link',
	'#moisture-value',
	'#water-btn',
	'#soil-alert',
	'#snooze-alert-btn'
];

export const fluoraDom = [
	{
		tag: 'h1',
		selector: '#plant-title',
		field: 'plantName',
		component: 'src/pages/FluoraPlantCare.svelte'
	},
	{
		tag: 'a',
		selector: '#care-guide-link',
		label: 'Care guide',
		component: 'src/pages/FluoraPlantCare.svelte'
	},
	{
		tag: 'span',
		selector: '#moisture-value',
		field: 'moistureLevel',
		component: 'src/components/PlantMoistureCard.svelte'
	},
	{
		tag: 'button',
		selector: '#water-btn',
		label: 'Water plant',
		component: 'src/components/PlantMoistureCard.svelte'
	},
	{
		tag: 'p',
		selector: '#soil-alert',
		field: 'soilAlert',
		component: 'src/components/SoilAlertBanner.svelte'
	},
	{
		tag: 'button',
		selector: '#snooze-alert-btn',
		label: 'Snooze alert',
		component: 'src/components/SoilAlertBanner.svelte'
	}
];

export const fluoraArtboards = [
	{ name: 'FluoraPlantCare desktop', html: fluoraHtml, viewport: 'desktop' },
	{ name: 'FluoraPlantCare tablet', html: fluoraHtml, viewport: 'tablet' },
	{ name: 'FluoraPlantCare phone', html: fluoraHtml, viewport: 'phone' }
];

export const fluoraShared = [
	{ name: 'PlantMoistureCard', path: 'src/components/PlantMoistureCard.svelte' },
	{ name: 'SoilAlertBanner', path: 'src/components/SoilAlertBanner.svelte' }
];

export const nudgeDom = [
	{ tag: 'span', selector: '#next-fire', field: 'nextFireAt' },
	{ tag: 'button', selector: '#snooze', label: 'Snooze' },
	{ tag: 'button', selector: '#dismiss', label: 'Dismiss' }
];

export function writeFixtureFactory(
	root: string,
	name: string,
	step: { id: string; inputs: string[]; outputs: string[] },
	fnName: string
) {
	const write = (file: string, content: string) => {
		const full = join(root, file);
		mkdirSync(dirname(full), { recursive: true });
		writeFileSync(full, content);
	};
	write(`designs/factories/${name}/factory.json`, JSON.stringify({ name, steps: [step] }));
	write(
		`output/built-factories/${name}/steps/${step.id}/${step.id}.ts`,
		`export async function ${fnName}(){return {}}`
	);
}

export async function captureLegend(page: Page, width: number) {
	if (process.env.TAKE_SCREENSHOT === 'true') {
		await page.locator(':root').evaluate(async (root) => {
			const doc = root.ownerDocument;
			await doc.fonts.ready;
			await Promise.all(Array.from(doc.images, (image) => image.decode()));
		});
		await page.locator('[data-callout-legend]').first().scrollIntoViewIfNeeded();
		await page.screenshot({ path: join(process.env.SCREENSHOT_DIR ?? '.', `legend-${width}.png`) });
	}
}

export async function measureDesignBoxes(browser: Browser) {
	const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
	try {
		await page.setContent(fluoraHtml, { waitUntil: 'load' });
		return await page.locator(':root').evaluate((rootEl, selectors) => {
			const doc = rootEl.ownerDocument;
			const view = doc.defaultView!;
			return Object.fromEntries(
				selectors.map((sel) => {
					const { left, top, width, height } = doc.querySelector(sel)!.getBoundingClientRect();
					const x = Math.round(left + view.scrollX);
					const y = Math.round(top + view.scrollY);
					return [sel, { x, y, width: Math.round(width), height: Math.round(height) }];
				})
			);
		}, fluoraSelectors);
	} finally {
		await page.close();
	}
}
