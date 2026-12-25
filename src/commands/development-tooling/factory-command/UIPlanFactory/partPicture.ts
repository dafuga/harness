import type { Locator, Page } from '@playwright/test';
import { ExpectedCliError } from '../../../../core/errors';
import type { PartCase } from './partPicture.types';
import {
	bringIntoView,
	cutOff,
	findOver,
	hideFloating,
	markPainted,
	missingHeight,
	restoreHidden
} from './partPictureDom';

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
		await part.evaluate(bringIntoView);
		await frames(page);
		const missing = await part.evaluate(missingHeight);
		if (missing <= 0) return;
		const size = page.viewportSize()!;
		await page.setViewportSize({ width: size.width, height: size.height + missing });
		await frames(page);
	}
}

const named = (names: string[]) => names.map((name) => `${name} is drawn over it`);

function refusal(meta: PartCase, faults: string[]) {
	const which = `${meta.part} (${meta.state}, ${meta.viewport})`;
	return new ExpectedCliError(`Picture refused for ${which}: ${faults.join('; ')}.`);
}

/** Hides floating layers until none is left on top; a layer under another shows up next round. */
async function clearOver(part: Locator): Promise<{ names: string[]; hidden: number }> {
	let hidden = 0;
	for (let round = 0; round < 8; round++) {
		await part.evaluate(markPainted);
		await part.evaluate(findOver);
		const found = await part.evaluate(hideFloating);
		hidden += found.hidden;
		if (!found.hidden) return { names: found.names, hidden };
	}
	return { names: ['something that is redrawn'], hidden };
}

/** A page can redraw a control after it was hidden, so the part is looked at again after the shot. */
async function cleanShot(part: Locator, meta: PartCase) {
	const covered = await clearOver(part);
	const found = [...named(covered.names), ...(await part.evaluate(cutOff))];
	if (found.length) throw refusal(meta, found);
	for (let attempt = 0; attempt < 3; attempt++) {
		const bytes = await part.screenshot({
			type: 'png',
			animations: 'disabled',
			caret: 'hide',
			timeout: 10_000
		});
		const after = await clearOver(part);
		if (after.names.length) throw refusal(meta, named(after.names));
		if (!after.hidden) return bytes;
	}
	throw refusal(meta, ['something keeps being drawn over it']);
}

/** Captures hide design-only things. A part a scene asks for by name is shown, even so. */
export const showWantedPart = (page: Page, part: string) =>
	page
		.locator(`[data-m~="${part}"][data-design-only]`)
		.evaluateAll((found) => found.forEach((el) => el.setAttribute('data-design-only', 'false')));

/**
 * The picture of one part alone. Floating controls and messages drawn over it are hidden for the
 * shot; anything else over it, or anything cutting it off, refuses the picture.
 */
export async function takePartPicture(page: Page, part: Locator, meta: PartCase) {
	const size = page.viewportSize()!;
	const style = await page.addStyleTag({ content: HIT_EVERYTHING });
	try {
		await fitHeight(page, part);
		const bytes = await cleanShot(part, meta);
		const box = await part.boundingBox();
		if (!box || box.width < 2 || box.height < 2) return null;
		return { bytes, box };
	} finally {
		await page.evaluate(restoreHidden);
		await style.evaluate((node) => (node as Element).remove());
		await page.setViewportSize(size);
	}
}
