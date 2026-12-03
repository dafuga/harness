// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import { replaceCrop, type DesignPicture } from './designPlanPictures';
import { paddedCropBoxes } from './paddedCropBoxes';
import { hasVisibleDetail } from './designCropSheet';
import type { Visual } from './checkDesignPlan.types';
import type { DetectedLayout, LayoutCropContext, PlannedLayout } from './layoutParts.types';
import { discoverExistingLayouts, matchLayoutParts } from './layoutCatalog';
import { discoverRepoModules } from './moduleCatalog';
import type { BoardDesign } from './designPlanStages.types';
import type { Design } from './generateDesignPlan.types';
import { showArtboard } from './designPlanArtboard';

/** Resolves detected layout landmarks against existing layouts and captures their crop PNGs. */
export async function preparePageLayouts(
	ctx: { page: Page; root: string; name: string; run: string },
	design: Design,
	primary: BoardDesign & { html: string; detectedLayouts: DetectedLayout[] }
) {
	const existingLayouts = await discoverExistingLayouts(
		ctx.root,
		ctx.name,
		design.library.map((l) => l.name)
	);
	const visibleText = primary.elements
		.map((e) => e.text)
		.filter(Boolean)
		.join(' ')
		.slice(0, 600);
	const repoModules = await discoverRepoModules(ctx.root, ctx.name, visibleText);
	primary.repoModules = repoModules;
	primary.layouts = matchLayoutParts(primary.detectedLayouts, existingLayouts, ctx.name);
	await showArtboard(ctx.page, primary.html);
	const layoutCrops = await captureLayoutCrops(
		{ page: ctx.page, board: primary.picture, elements: primary.elements, run: ctx.run },
		primary.layouts
	);
	return { existingLayouts, layoutCrops, repoModules };
}

/** Captures a clean unoccluded backdrop image when a modal dialog sits above shell landmarks. */
async function backdropBoard(page: Page, board: DesignPicture): Promise<DesignPicture> {
	await page.evaluate(() => {
		const sel =
			'[role="dialog"],[role="alertdialog"],dialog[open],[aria-modal="true"],[class*="scrim"],[class*="backdrop"],[class*="overlay"]';
		for (const el of globalThis.document.body.querySelectorAll(sel)) {
			const h = el as unknown as { style: { visibility: string }; dataset: Record<string, string> };
			h.dataset.harnessPrevVis = h.style.visibility;
			h.style.visibility = 'hidden';
		}
	});
	try {
		return { ...board, bytes: await page.screenshot({ animations: 'disabled' }) };
	} finally {
		await page.evaluate(() => {
			for (const el of globalThis.document.body.querySelectorAll('[data-harness-prev-vis]')) {
				const h = el as unknown as {
					style: { visibility: string };
					dataset: Record<string, string>;
				};
				h.style.visibility = h.dataset.harnessPrevVis ?? '';
				delete h.dataset.harnessPrevVis;
			}
		});
	}
}

/** Cuts verified crop PNGs for every detected layout component on the primary artboard. */
export async function captureLayoutCrops(ctx: LayoutCropContext, layouts: PlannedLayout[]) {
	const pictures: DesignPicture[] = [];
	const visual: Visual[] = [];
	const unoccluded = layouts.some((l) => l.backdrop)
		? await backdropBoard(ctx.page, ctx.board)
		: ctx.board;
	for (const layout of layouts) {
		const source = layout.backdrop ? unoccluded : ctx.board;
		const boxes = layout.backdrop
			? [layout.rect]
			: paddedCropBoxes(ctx.elements, [layout.rect], ctx.board);
		const part = { name: layout.name, file: layout.image, boxes };
		const picture = await replaceCrop(ctx.page, source, part, ctx.run);
		const ok = await hasVisibleDetail(ctx.page, picture);
		pictures.push(picture);
		visual.push({
			name: layout.name,
			image: picture.file,
			elementIds: [layout.elementId],
			separate: false,
			backdrop: layout.backdrop,
			verdict: ok ? 'OK' : 'rejected',
			model: 'layout-landmark',
			reason: ok
				? `Detected ${layout.layoutRole} layout component (${layout.id}) at ${layout.elementId}.`
				: `Layout crop ${layout.name} was blank or uniform.`,
			sha256: picture.sha256
		});
	}
	return { pictures, visual };
}
