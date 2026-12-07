// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import { fillArtboardPlaceholders } from './artboardPlaceholders';
import type { PageHeaderRule } from './buildAppSettings.types';
import { renderedCropBoxes } from './designCropCandidates';
import { pageLooks } from './designLook';
import { showArtboard } from './designPlanArtboard';
import { savePicture } from './designPlanPictures';
import type { Design } from './generateDesignPlan.types';
import { detectLayoutLandmarks } from './layoutParts';
import type { PlannedLayout } from './layoutParts.types';

/**
 * Shows each artboard or library board of a design, pictures it and reads its crop boxes; an
 * artboard also gets its layout landmarks, with the page headers `harness.build.json` names.
 */
export async function capture(
	page: Page,
	design: Design,
	kind: 'artboards' | 'library',
	at: { run: string; pageHeaders: PageHeaderRule[] }
) {
	const { run, pageHeaders } = at;
	const pictures = [];
	for (const [i, item] of design[kind].entries()) {
		const html = fillArtboardPlaceholders(await design.tree.read(item.path));
		const viewport = await showArtboard(page, html);
		const image = await page.screenshot({ animations: 'disabled' });
		const opts = { artboard: item.path, artboardIndex: i, phoneOnly: i > 0, pageHeaders };
		const detectedLayouts = kind === 'artboards' ? await detectLayoutLandmarks(page, opts) : [];
		pictures.push({
			html,
			viewport,
			detectedLayouts,
			layouts: [] as PlannedLayout[],
			elements: await renderedCropBoxes(page),
			...(kind === 'artboards' && i === 0 ? { looks: await pageLooks(page) } : {}),
			picture: await savePicture(
				run,
				(kind === 'artboards' ? 'artboard' : 'library') + '-' + i + '.png',
				item.name,
				image
			)
		});
	}
	return pictures;
}
