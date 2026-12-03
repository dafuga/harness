// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import { missingTexts } from './designContentInventory';
import type { ReferenceLayout } from './designReferenceArtboards.types';
import type { BehindSeen, DrawnFill, PageBehindPlan } from './designPageBehind.types';

/** A dialog leaves at least this share of its page in view; one that covers it shows none. */
const leastShown = 0.3;
/** A phone sheet fills the artboard: a dimmed area of this share with no page behind it fails. */
const mostVeil = 0.15;
const leastWords = 5;
/** A background at least this opaque hides what is under it; one below `clear` hides nothing. */
const solid = 0.95,
	clear = 0.05;
const percent = (share: number) => Math.round(share * 100) + '%';

/** Every background at a grid of points, topmost first, and every background of the drawing. */
function drawnFills(page: Page) {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const { innerWidth: wide, innerHeight: high } = globalThis;
		const behind = doc.querySelector<HTMLElement>('[data-behind]');
		const fill = (el: Element) => {
			const { backgroundColor, backgroundImage } = globalThis.getComputedStyle(el);
			const box = el.getBoundingClientRect();
			const w = Math.min(box.right, wide) - Math.max(box.left, 0);
			const h = Math.min(box.bottom, high) - Math.max(box.top, 0);
			return {
				colour: backgroundColor,
				image: backgroundImage,
				page: behind?.contains(el) === true,
				body: el === doc.body,
				share: (Math.max(w, 0) * Math.max(h, 0)) / (wide * high)
			};
		};
		const across = 12,
			down = 8;
		const at = (i: number) =>
			doc.elementsFromPoint(
				(((i % across) + 0.5) * wide) / across,
				((Math.floor(i / across) + 0.5) * high) / down
			);
		return {
			marked: behind !== null && doc.querySelector('[data-scrim]') !== null,
			text: behind === null ? '' : behind.innerText,
			points: Array.from({ length: across * down }, (_, i) => at(i).map(fill)),
			fills: [...doc.body.querySelectorAll('*')].map(fill)
		};
	});
}

/** How opaque a computed background is: an image, or a colour without alpha, is solid. @pure */
function opacity({ colour, image }: DrawnFill): number {
	if (image !== 'none') return 1;
	const part = colour.startsWith('rgba(') ? colour.split(',')[3] : colour.split('/')[1];
	return part === undefined ? 1 : parseFloat(part) / (part.includes('%') ? 100 : 1);
}

/**
 * What a rendered drawing shows of the page behind its dialog: whether the page and its scrim are
 * marked, the page's text, the share of the artboard where the page is the topmost opaque thing,
 * and the largest see-through fill that lies outside the page.
 */
export async function behindSeen(page: Page): Promise<BehindSeen> {
	const { marked, text, points, fills } = await drawnFills(page);
	const onTop = (stack: DrawnFill[]) =>
		stack.find((fill) => fill.page || fill.body || opacity(fill) >= solid)?.page === true;
	const veils = fills.filter(
		(fill) => !fill.page && opacity(fill) > clear && opacity(fill) < solid
	);
	return {
		marked,
		text,
		shown: points.filter(onTop).length / points.length,
		veil: Math.max(0, ...veils.map((fill) => fill.share))
	};
}

/** Why a drawn page behind is empty, if it is: the texts of that page it does not show. @pure */
function emptyPage(seen: BehindSeen, { page, items }: PageBehindPlan): string | undefined {
	const missing = missingTexts(seen.text, items);
	const words = seen.text.split(/\s+/).filter(Boolean).length;
	if (!missing.length && words >= leastWords) return undefined;
	const lacks = missing.length
		? ': it lacks ' +
			(missing.length + ' of ' + items.length + ' texts of ' + page + ': ') +
			missing.map((text) => '"' + text + '"').join('; ')
		: '';
	return (
		'the page behind the dialog is empty' +
		lacks +
		': draw that page with its real content, never bars or blank boxes in its place.'
	);
}

/**
 * The measured failure of a dialog's backdrop, worded for the next model. On the desktop the page
 * must be there, hold its content and show around the dialog; on the phone the dialog is a sheet
 * that fills the artboard, so a dimmed empty area fails. @pure
 */
export function behindFailure(
	layout: ReferenceLayout,
	seen: BehindSeen,
	plan: PageBehindPlan
): string | undefined {
	if (layout === 'phone')
		return seen.veil > mostVeil
			? 'on the phone the dialog is a sheet that fills the artboard, but a dimmed area covers ' +
					(percent(seen.veil) + ' of it with no page behind it: fill the artboard with the ') +
					'sheet and draw no scrim or dimmed area.'
			: undefined;
	if (!seen.marked)
		return (
			'the page behind the dialog is not marked: draw the page ' +
			plan.page +
			' inside one element marked data-behind that fills the artboard, then one element marked data-scrim that dims it, then the dialog.'
		);
	const empty = plan.board ? undefined : emptyPage(seen, plan);
	if (empty || seen.shown >= leastShown) return empty;
	return (
		'the page behind the dialog shows through only ' +
		(percent(seen.shown) + ' of the artboard (at least ' + percent(leastShown) + '): ') +
		(plan.board
			? 'draw only the dialog on a transparent body, with no backdrop, overlay or scrim of your own.'
			: 'keep the dialog to its own box and let the page marked data-behind fill the artboard around it.')
	);
}

/** The drawing as its colours are measured: without the scrim that dims the page behind. */
export async function pictureWithoutScrim(page: Page): Promise<Buffer> {
	await page.evaluate(() => {
		for (const scrim of globalThis.document.querySelectorAll<HTMLElement>('[data-scrim]'))
			scrim.style.visibility = 'hidden';
	});
	return page.screenshot();
}

/** Take the page and its scrim away, so the defect scans that follow measure the dialog alone. */
export async function dialogAlone(page: Page): Promise<void> {
	await page.evaluate(() => {
		for (const layer of globalThis.document.querySelectorAll('[data-behind],[data-scrim]'))
			layer.remove();
	});
}
