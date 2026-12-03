// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { DesignBox, DesignElement } from './buildPartRows.types';
import { renderedCropBoxes } from './designCropCandidates';
import type { DesignLooks } from './designLook.types';
import { inspectPlanBoard } from './designPlanArtboard';
import { readPageDesign } from './pageDesignManifest';
import type { ElementLook } from './part-tester/partLook.types';
import { partSightGlobal, partSightScript } from './part-tester/partSightScript';

const place = (rect: DesignBox) => `${rect.x},${rect.y} ${rect.width}x${rect.height}`;

/** The size the plan measured the artboard at: the one it declares, else the desktop size. */
async function fitArtboard(page: Page) {
	const meta = page.locator('meta[name="artboard-size"]').first();
	const size = await meta.getAttribute('content', { timeout: 1000 }).catch(() => null);
	const bounds = /^(\d{2,4})x(\d{2,4})$/i.exec(size ?? '');
	const [width, height] = bounds ? [Number(bounds[1]), Number(bounds[2])] : [1440, 900];
	await page.setViewportSize({ width, height });
}

/**
 * Pure: why a fresh render is not the artboard the plan's elements were read from, or '' when
 * every plan element is found again at the same place.
 */
export function artboardDrift(
	plan: DesignElement[],
	fresh: { id: string; rect: DesignBox }[]
): string {
	const now = new Map(fresh.map((element) => [element.id, element.rect]));
	for (const { id, rect } of plan) {
		const seen = now.get(id);
		if (!seen) return `the plan's ${id} is not in the approved artboard as it renders now`;
		if (place(seen) !== place(rect))
			return `${id} is at ${place(rect)} in the plan and at ${place(seen)} in the approved artboard as it renders now`;
	}
	return '';
}

/**
 * How the approved desktop artboard draws every element of the plan, read again by script: no
 * model is called. Ids are positions in the document, so the same file gives the same ids; the
 * looks are kept only when every plan element is found again with the same rectangle. Whatever
 * stops the reading is a reason, never an error: a look that was not read is not judged.
 */
export async function readDesignLooks(
	root: string,
	name: string,
	plan: DesignElement[]
): Promise<DesignLooks> {
	try {
		const design = await readPageDesign(root, name);
		const html = await design.tree.read(design.artboards[0].path);
		const script = await partSightScript();
		return await inspectPlanBoard(root, html, async (page) => {
			await fitArtboard(page);
			const drift = artboardDrift(plan, await renderedCropBoxes(page));
			if (drift) return { reason: drift };
			await page.evaluate(script);
			const looks = await page.evaluate(
				(global) =>
					(globalThis as unknown as Record<string, { designLooks(): ElementLook[] }>)[
						global
					].designLooks(),
				partSightGlobal
			);
			return { looks: new Map(looks.map((look, index) => [`e${index + 1}`, look])) };
		});
	} catch (error) {
		const said = error instanceof Error ? error.message : String(error);
		return { reason: said.split('\n')[0].trim().slice(0, 240) };
	}
}
