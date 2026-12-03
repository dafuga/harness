// @harness-uid u_kw7hf3onif
import type { Browser, Page } from '@playwright/test';
import { missingTexts } from './designContentInventory';
import type { PictureCheck } from './designReferenceDrawing.types';
import { alikeFill, pictureFills, rgb } from './designReferenceFills';
import type { Fill, PictureFills } from './designReferenceFills.types';
import type { StyleMatch, StyleMeasure } from './designStyleScore.types';

/** A drawing in the style pictures' surfaces scores near 1; another theme or palette far below. */
const leastStyle = 0.7;
/** A body margin may spill a few pixels; more means the declared height cuts content off. */
const tallBy = 8;
const percent = (share: number) => Math.round(share * 100) + '%';

/**
 * How much of a drawing's flat colour area is in a colour some style picture uses, and its
 * largest fill that none uses. Where things sit is not compared: a new screen has its own layout.
 * @pure
 */
export function styleScore(drawn: PictureFills, style: PictureFills[]): StyleMatch {
	const known = style.flatMap((picture) => picture.whole.map(([fill]) => fill));
	let area = 0,
		matched = 0,
		odd: Fill | undefined;
	for (const [fill, pixels] of drawn.whole) {
		area += pixels;
		if (known.some((colour) => alikeFill(colour, fill))) matched += pixels;
		else if (!odd || pixels > odd[1]) odd = [fill, pixels];
	}
	return { score: area ? matched / area : 0, odd: odd && { fill: odd[0], share: odd[1] / area } };
}

/** What a person reads on the drawing or hears from its labels, and how far it outgrows its height. */
function shownContent(page: Page) {
	return page.evaluate(() => {
		const { documentElement: html, body } = globalThis.document;
		const named = ['aria-label', 'title', 'alt', 'placeholder', 'value'];
		const labels = [...body.querySelectorAll('*')].flatMap((el) =>
			named.map((name) => el.getAttribute(name) ?? '')
		);
		return {
			text: [body.innerText, ...labels].join('\n'),
			tall: Math.max(html.scrollHeight, body.scrollHeight)
		};
	});
}

/**
 * Measure a styled drawing: its declared height holds its content, its colours are the style
 * pictures', and it shows every inventory item. It is never compared with the old screen.
 */
export function styleCheck(browser: Browser, measure: StyleMeasure): PictureCheck {
	const { size, palette, texts } = measure;
	return async (page, picture) => {
		const shown = await shownContent(page);
		const { score, odd } = styleScore(await pictureFills(browser, picture, size), palette);
		const missing = missingTexts(shown.text, texts);
		const contentShown = texts.length - missing.length;
		measure.record({
			style: Math.round(score * 100) / 100,
			contentShown,
			contentItems: texts.length
		});
		if (shown.tall > size.height + tallBy)
			return (
				'the content is ' +
				(shown.tall - size.height) +
				('px taller than the declared ' + size.height) +
				'px artboard: declare the height the content needs.'
			);
		if (score < leastStyle)
			return (
				'only ' +
				percent(score) +
				' of the drawing is in the colours of the style pictures' +
				(' (at least ' + percent(leastStyle) + ')') +
				(odd
					? ': ' + rgb(odd.fill) + ' fills ' + percent(odd.share) + ' of it and none has it'
					: '') +
				'. Use the surface colours the style pictures show.'
			);
		return missing.length
			? 'the drawing lacks ' +
					missing.length +
					' of ' +
					texts.length +
					' content items: ' +
					missing
						.slice(0, 6)
						.map((text) => '"' + text + '"')
						.join('; ') +
					': show each with its exact text.'
			: undefined;
	};
}
