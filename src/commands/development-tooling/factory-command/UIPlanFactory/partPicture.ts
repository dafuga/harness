import type { Locator, Page } from '@playwright/test';
import { ExpectedCliError } from '../../../../core/errors';
import { clearOver, cutOff, missingHeight, restoreHidden } from './partPictureDom';

export interface PartCase {
	part: string;
	state: string;
	viewport: string;
}

const HIT_EVERYTHING = '*,*::before,*::after{pointer-events:auto!important}';

const frames = (page: Page) =>
	page.evaluate(
		() =>
			new Promise<void>((done) =>
				globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(() => done()))
			)
	);

/** Makes the window as tall as the part needs, so nothing below the fold is lost. */
async function fitHeight(page: Page, part: Locator) {
	for (let attempt = 0; attempt < 4; attempt++) {
		await part.evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
		await frames(page);
		const missing = await part.evaluate(missingHeight);
		if (missing <= 0) return;
		const size = page.viewportSize()!;
		await page.setViewportSize({ width: size.width, height: size.height + missing });
		await frames(page);
	}
}

async function faults(part: Locator): Promise<string[]> {
	const covered = await part.evaluate(clearOver);
	return [...covered.map((name) => `${name} is drawn over it`), ...(await part.evaluate(cutOff))];
}

/**
 * The picture of one part alone. Floating controls and messages drawn over it are hidden for the
 * shot; anything else over it, or anything cutting it off, refuses the picture.
 */
export async function takePartPicture(page: Page, part: Locator, meta: PartCase) {
	const size = page.viewportSize()!;
	const style = await page.addStyleTag({ content: HIT_EVERYTHING });
	try {
		await fitHeight(page, part);
		const found = await faults(part);
		if (found.length)
			throw new ExpectedCliError(
				`Picture refused for ${meta.part} (${meta.state}, ${meta.viewport}): ${found.join('; ')}.`
			);
		const box = await part.boundingBox();
		if (!box || box.width < 2 || box.height < 2) return null;
		const bytes = await part.screenshot({
			type: 'png',
			animations: 'disabled',
			caret: 'hide',
			timeout: 10_000
		});
		return { bytes, box };
	} finally {
		await page.evaluate(restoreHidden);
		await style.evaluate((node) => (node as Element).remove());
		await page.setViewportSize(size);
	}
}
