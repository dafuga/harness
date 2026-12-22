import type { Browser, Page } from '@playwright/test';
import {
	applyHubState,
	dispatchHubActions,
	locatePartElement,
	waitForStableFrame
} from '../../../planning-collaboration/design-command/prototypeDriver';
import {
	HUB_COMPONENT_SCENES,
	HUB_PAGE_RECIPES
} from '../../../planning-collaboration/design-command/prototypeHubScenes';
import { openPrototypePage } from '../../../planning-collaboration/design-command/prototypeReferenceCropper';
import type {
	CropViewport,
	ReferenceCropEntry
} from '../../../planning-collaboration/design-command/prototypeReferenceCrops.types';
import { readDrawn } from './shownContent';
import type { DrawnContent } from './shownContent.types';

export interface CropReading {
	id: string;
	padding: string;
	drawn: DrawnContent;
}
type Source = Parameters<typeof openPrototypePage>[1];

const paddingOf = (el: Element) => globalThis.getComputedStyle(el).padding;

/** Opens the scene a crop was taken from, with the same clicks in the same order. */
async function openScene(page: Page, crop: ReferenceCropEntry) {
	if (crop.kind === 'page') {
		const recipe = HUB_PAGE_RECIPES.find((entry) => entry.pageName === crop.part);
		if (!recipe) throw Error(`${crop.id} has no scene`);
		await dispatchHubActions(page, recipe.setup);
		if (recipe.route !== 'signin') await applyHubState(page, crop.state);
		await waitForStableFrame(page);
		return;
	}
	const scene = HUB_COMPONENT_SCENES.find(
		(entry) => entry.parts.includes(crop.part) && (entry.state ?? 'default') === crop.state
	);
	if (!scene) throw Error(`${crop.id} has no scene`);
	await dispatchHubActions(page, scene.setup);
	for (const selector of scene.clickSelectors ?? [])
		await page
			.locator(selector)
			.first()
			.click({ timeout: 2000 })
			.catch(() => undefined);
	await waitForStableFrame(page);
}

async function readCrop(page: Page, crop: ReferenceCropEntry): Promise<CropReading> {
	await openScene(page, crop);
	const part =
		crop.kind === 'page'
			? page.locator('body')
			: (await locatePartElement(page, crop.part))?.locator;
	if (!part) throw Error(`${crop.id} is not in its scene`);
	const drawn = await readDrawn(part);
	return { id: crop.id, padding: await part.evaluate(paddingOf), drawn };
}

/** What every crop shows, read from the approved prototype it was taken from. */
export async function readScenes(browser: Browser, source: Source, crops: ReferenceCropEntry[]) {
	const viewports = [...new Set(crops.map((crop) => crop.viewport))] as CropViewport[];
	const readings = await Promise.all(
		viewports.map(async (viewport) => {
			const page = await openPrototypePage(browser, source, viewport);
			const found: CropReading[] = [];
			for (const crop of crops)
				if (crop.viewport === viewport) found.push(await readCrop(page, crop));
			await page.context().close();
			return found;
		})
	);
	return new Map(readings.flat().map((reading) => [reading.id, reading]));
}
