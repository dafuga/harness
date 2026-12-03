// @harness-uid u_kw7hf3onif
import type { Browser, Page } from '@playwright/test';
import type { ApprovedBoard, ChangedRegion, ChangeMeasure } from './designChange.types';
import { artboardParts, changedParts, keptTexts, mergedRegions } from './designChangeParts';
import { maskedShot, pixelRegion } from './designChangePicture';
import type { PictureCheck } from './designReferenceDrawing.types';
import { pictureFills } from './designReferenceFills';
import { referenceFailure, withArtboardPage } from './designReferenceRender';
import { styleScore } from './designStyleScore';

/** A change drawn in the approved artboard's colours scores near 1; another palette far below. */
const leastStyle = 0.7;
const percent = (share: number) => Math.round(share * 100) + '%';
const quote = (texts: string[]) =>
	texts
		.slice(0, 6)
		.map((text) => '"' + text + '"')
		.join('; ');

/** Where the parts differ; when none does, the box of the pixels that do. */
async function changedRegions(
	browser: Browser,
	old: ApprovedBoard,
	drawn: { parts: ApprovedBoard['parts']; picture: Buffer }
): Promise<ChangedRegion[]> {
	const { added, removed } = changedParts(old.parts, drawn.parts);
	const regions = [...mergedRegions(added, 'added'), ...mergedRegions(removed, 'removed')];
	if (regions.length) return regions;
	const box = await pixelRegion(browser, [old.bytes, drawn.picture], old.size);
	return box ? [{ kind: 'restyled', ...box }] : [];
}

/** With the changed regions covered on both, the new picture must still be the approved one. */
async function outsideFailure(
	browser: Browser,
	page: Page,
	old: ApprovedBoard,
	regions: ChangedRegion[]
) {
	const drawn = await maskedShot(page, regions);
	const approved = await withArtboardPage(browser, old, (shown) => maskedShot(shown, regions));
	const fills = await pictureFills(browser, approved, old.size);
	const failure = await referenceFailure(browser, drawn, old.size, { bytes: approved, fills });
	return failure && 'outside the changed regions ' + failure + ' Change only what was asked.';
}

/**
 * Measure a changed artboard against the approved one it was drawn from: something changed,
 * every old text the change does not name is still shown, the picture outside the changed
 * regions is still the approved one, and the whole is in the approved artboard's colours.
 */
export function changeCheck(
	browser: Browser,
	old: ApprovedBoard,
	asked: { change: string; record: (measure: ChangeMeasure) => void }
): PictureCheck {
	return async (page, picture) => {
		const drawn = await artboardParts(page);
		const regions = await changedRegions(browser, old, { parts: drawn.parts, picture });
		const { lacking, texts } = keptTexts(old.parts, drawn.shown, asked.change);
		const { score } = styleScore(await pictureFills(browser, picture, old.size), [old.fills]);
		asked.record({ texts, regions, style: Math.round(score * 100) / 100 });
		if (!regions.length)
			return 'nothing changed: the drawing is the approved artboard. Make the change asked for.';
		if (lacking.length)
			return (
				'the drawing lacks ' +
				(lacking.length + ' of ' + texts.total) +
				(' texts of the approved artboard: ' + quote(lacking)) +
				'. Keep every text the change does not name.'
			);
		const outside = await outsideFailure(browser, page, old, regions);
		if (outside) return outside;
		return score < leastStyle
			? 'only ' +
					percent(score) +
					' of the drawing is in the colours of the approved artboard' +
					(' (at least ' + percent(leastStyle) + ')') +
					': draw the change with the colours the artboard already uses.'
			: undefined;
	};
}
