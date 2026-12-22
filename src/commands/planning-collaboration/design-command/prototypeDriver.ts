import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { showWantedPart, takePartPicture } from '../../development-tooling/factory-command/UIPlanFactory/partPicture';
import { pngHeaderDimensions, sha256Hex } from './prototypeReferenceCropsSchema';
import { comparisonCss, layoutCrop } from './prototypeComparisonMode';
import { PROTOTYPE_PART_ATTRIBUTE } from './prototypeView';
import { HUB_FALLBACK_SELECTORS, HUB_STATE_ACTIONS } from './prototypeHubScenes';
import type {
	CropBounds,
	CropKind,
	CropMethod,
	CropViewport,
	ReferenceCropEntry
} from './prototypeReferenceCrops.types';

const STABLE_FRAME_SCRIPT = `(async () => {
	await document.fonts.ready;
	const imgs = [...document.images].filter((img) => img.complete && img.naturalWidth > 0 && img.getClientRects().length > 0);
	await Promise.race([
		Promise.all(imgs.map((img) => img.decode().catch(() => undefined))),
		new Promise((resolve) => setTimeout(resolve, 400))
	]);
	await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
})()`;

/**
 * Hides design-only sections (data-design-only, "How this page is made", labels toggle overlays,
 * and prototype-only tools) before capturing prototype reference crops for comparison.
 */
export async function hideDesignOnlyElements(page: Page): Promise<void> {
	await page.addStyleTag({ content: comparisonCss }).catch(() => undefined);
	await page.evaluate(() => {
		const doc = (globalThis as unknown as { document: Document }).document;
		for (const el of doc.querySelectorAll('details, summary, button, section, div, aside')) {
			const text = (el.textContent ?? '').trim();
			if (/^How this page is made\b/i.test(text) && el.children.length <= 4) {
				const target = el.closest('details, section, .page-contracts') ?? el;
				target.setAttribute('data-design-only', 'true');
			}
		}
	});
}

export async function waitForStableFrame(page: Page): Promise<void> {
	await page.evaluate(STABLE_FRAME_SCRIPT);
}

export async function dispatchHubActions(page: Page, actions: string[]): Promise<void> {
	if (!actions.length) return;
	await page.evaluate((acts) => {
		const doc = (globalThis as unknown as { document: Document }).document;
		const host = doc.querySelector('#app') ?? doc.body;
		for (const act of acts) {
			const trigger = doc.createElement('button');
			trigger.type = 'button';
			trigger.setAttribute('data-a', act);
			trigger.style.display = 'none';
			host.appendChild(trigger);
			trigger.click();
			trigger.remove();
		}
	}, actions);
}

export async function dispatchHubAction(page: Page, action: string): Promise<void> {
	await dispatchHubActions(page, [action]);
}

export async function applyHubState(page: Page, state: string): Promise<void> {
	let mapped = 'filled';
	if (state === 'unavailable') mapped = 'error';
	else if (['empty', 'loading'].includes(state)) mapped = state;
	await dispatchHubActions(page, HUB_STATE_ACTIONS[state] ?? ['pstate:' + mapped]);
}

async function firstVisible(locator: Locator): Promise<Locator | null> {
	const count = await locator.count();
	for (let i = 0; i < Math.min(count, 8); i++) {
		const candidate = locator.nth(i);
		const box = await candidate.boundingBox().catch(() => null);
		if (box && box.width >= 2 && box.height >= 2) return candidate;
	}
	return null;
}

export async function locatePartElement(
	page: Page,
	partName: string
): Promise<{ locator: Locator; selector: string; method: CropMethod } | null> {
	const dataPart = `[${PROTOTYPE_PART_ATTRIBUTE}="${partName}"]`;
	const exactPart = await firstVisible(page.locator(dataPart));
	if (exactPart) return { locator: exactPart, selector: dataPart, method: 'data-part' };

	const dataM = `[data-m~="${partName}"]`;
	const hubPart = await firstVisible(page.locator(dataM));
	if (hubPart) return { locator: hubPart, selector: dataM, method: 'data-m' };

	const fallback = HUB_FALLBACK_SELECTORS[partName];
	if (!fallback) return null;
	const byFallback = await firstVisible(page.locator(fallback));
	if (byFallback) return { locator: byFallback, selector: fallback, method: 'bbox' };
	return null;
}

export async function saveCropPng(
	outDir: string,
	meta: {
		kind: CropKind;
		part: string;
		page: string;
		state: string;
		viewport: CropViewport;
	},
	bytes: Buffer,
	crop: CropBounds
): Promise<ReferenceCropEntry> {
	const id = `${meta.kind}-${meta.part}-${meta.state}-${meta.viewport}`;
	const relFile = `reference-crops/${id}.png`;
	const fullDir = join(outDir, 'reference-crops');
	if (!existsSync(fullDir)) mkdirSync(fullDir, { recursive: true });
	writeFileSync(join(outDir, relFile), bytes);
	const dims = pngHeaderDimensions(bytes);
	return {
		id,
		kind: meta.kind,
		part: meta.part,
		page: meta.page,
		state: meta.state,
		viewport: meta.viewport,
		file: relFile,
		sha256: sha256Hex(bytes),
		bytes: bytes.length,
		width: dims.width,
		height: dims.height,
		crop
	};
}

export async function captureViewportCrop(
	page: Page,
	outDir: string,
	meta: { part: string; page: string; state: string; viewport: CropViewport },
	size: { width: number; height: number }
): Promise<ReferenceCropEntry> {
	await hideDesignOnlyElements(page);
	await waitForStableFrame(page);
	const bytes = await page.screenshot({
		type: 'png',
		animations: 'disabled',
		caret: 'hide',
		timeout: 15_000
	});
	return saveCropPng(outDir, { ...meta, kind: 'page' }, bytes, {
		x: 0,
		y: 0,
		width: size.width,
		height: size.height,
		selector: 'viewport',
		method: 'viewport'
	});
}

export async function captureElementCrop(
	page: Page,
	outDir: string,
	meta: { part: string; page: string; state: string; viewport: CropViewport }
): Promise<ReferenceCropEntry | null> {
	await showWantedPart(page, meta.part);
	const found = await locatePartElement(page, meta.part);
	if (!found) return null;
	await found.locator.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => undefined);
	await waitForStableFrame(page);
	const taken = await takePartPicture(page, found.locator, meta);
	if (!taken) return null;
	const { bytes, box } = taken;
	return saveCropPng(outDir, { ...meta, kind: 'component' }, bytes, {
		x: Math.max(0, Math.round(box.x)),
		y: Math.max(0, Math.round(box.y)),
		width: Math.max(1, Math.round(box.width)),
		height: Math.max(1, Math.round(box.height)),
		selector: found.selector,
		method: found.method
	});
}

export async function captureLayout(
	page: Page,
	outDir: string,
	route: string,
	state: string,
	viewport: CropViewport
) {
	await hideDesignOnlyElements(page);
	await waitForStableFrame(page);
	const { bytes, width, height } = await layoutCrop(page, route);
	return saveCropPng(
		outDir,
		{ kind: 'component', part: 'AppShell', state: route + '-' + state, viewport, page: route },
		bytes,
		{ x: 0, y: 0, width, height, selector: 'AppShell', method: 'bbox' }
	);
}
