// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { ChipLabel, ChipNeighbours } from './designReferenceDefects.types';
import { coveredTexts, spilledTexts } from './designReferenceOverlaps';

const fewBoxes = 3;

/**
 * Small square boxes with nothing drawn in them, as elements or as ::before/::after: what a model
 * leaves where an icon belongs. Round dots, switches and avatars with text are not counted.
 */
export function emptyIconBoxes(page: Page) {
	return page.evaluate(() => {
		const clear = new Set(['rgba(0, 0, 0, 0)', 'transparent']);
		const iconBox = (s: {
			width: string;
			height: string;
			borderTopWidth: string;
			borderTopStyle: string;
			backgroundColor: string;
			borderTopLeftRadius: string;
		}) => {
			const [w, h] = [parseFloat(s.width), parseFloat(s.height)];
			const edged = parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none';
			const sized = Math.min(w, h) >= 10 && Math.max(w, h) <= 32 && w / h > 0.7 && w / h < 1.4;
			const round = parseFloat(s.borderTopLeftRadius) >= Math.min(w, h) * 0.4;
			return sized && !round && (edged || !clear.has(s.backgroundColor));
		};
		const shown = (el: Element) => {
			const own = globalThis.getComputedStyle(el);
			return !el.closest('svg') && own.display !== 'none' && own.visibility !== 'hidden';
		};
		const boxesOf = (el: Element) => {
			const box = el.getBoundingClientRect();
			const size = { width: box.width + 'px', height: box.height + 'px' };
			const empty = !el.children.length && !(el.textContent ?? '').trim();
			const own = empty && iconBox({ ...pick(globalThis.getComputedStyle(el)), ...size });
			const made = ['::before', '::after']
				.map((pseudo) => globalThis.getComputedStyle(el, pseudo))
				.filter((style) => style.content === '""' && iconBox(pick(style)));
			return (own ? 1 : 0) + made.length;
		};
		return [...globalThis.document.body.querySelectorAll('*')]
			.filter(shown)
			.reduce((boxes, el) => boxes + boxesOf(el), 0);
		function pick(s: ReturnType<typeof globalThis.getComputedStyle>) {
			const {
				width,
				height,
				borderTopWidth,
				borderTopStyle,
				backgroundColor,
				borderTopLeftRadius
			} = s;
			return {
				width,
				height,
				borderTopWidth,
				borderTopStyle,
				backgroundColor,
				borderTopLeftRadius
			};
		}
	});
}

/**
 * Every chip (anything with a fill or border and text) with the drawn text boxes of what stands
 * before and after it in its parent. Blank text between them is skipped.
 */
export function chipNeighbours(page: Page): Promise<ChipNeighbours[]> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const clear = new Set(['rgba(0, 0, 0, 0)', 'transparent']);
		const painted = (el: Element) => {
			const s = globalThis.getComputedStyle(el);
			const edged = parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none';
			return !clear.has(s.backgroundColor) || edged;
		};
		const ws = /(?:\\[nrt]|[\s\u200b-\u200d\ufeff])+/g;
		const words = (node: Node) => (node.textContent ?? '').replace(ws, ' ').trim().slice(0, 40);
		const flat = ({ left, right, top, bottom }: DOMRect) => ({ left, right, top, bottom });
		// Letters line by line, cut where their element ends (an ellipsis); a block's width is not ink.
		const ink = (node: Node) => {
			const walker = doc.createTreeWalker(node, 4);
			const texts = node.nodeType === 3 ? [node as Text] : [];
			while (walker.nextNode()) texts.push(walker.currentNode as Text);
			const lines = texts.flatMap((text) => {
				const range = doc.createRange();
				range.setStart(text, Math.max(0, text.data.search(/\S/)));
				range.setEnd(text, text.data.trimEnd().length);
				const held = text.parentElement!.getBoundingClientRect();
				const cut = (line: DOMRect) => ({ ...flat(line), right: Math.min(line.right, held.right) });
				return [...range.getClientRects()].map(cut);
			});
			const edge = (side: 'left' | 'right' | 'top' | 'bottom') => lines.map((line) => line[side]);
			return {
				left: Math.min(...edge('left')),
				right: Math.max(...edge('right')),
				top: Math.min(...edge('top')),
				bottom: Math.max(...edge('bottom'))
			};
		};
		const described = (node?: Node) =>
			node && {
				text: words(node),
				painted: node.nodeType === 1 && painted(node as Element),
				...ink(node)
			};
		const chips = [...doc.body.querySelectorAll('*')].filter(
			(el) => !el.closest('svg') && painted(el) && words(el)
		);
		return chips.map((el) => {
			const beside = [...el.parentNode!.childNodes].filter((n) => n.nodeType !== 3 || words(n));
			const at = beside.indexOf(el);
			return {
				text: words(el),
				...flat(el.getBoundingClientRect()),
				before: described(beside[at - 1]),
				after: described(beside[at + 1])
			};
		});
	});
}

const closest = 2.5;

/** A chip is small; a painted panel beside another panel is layout, not a chip. */
const chipSized = (chip: ChipNeighbours) =>
	chip.bottom - chip.top <= 48 && chip.right - chip.left <= 240;

/** Plain text on the chip's own line: a neighbour that is itself a chip keeps its own padding. */
const plainBeside = (chip: ChipNeighbours, label: ChipLabel | undefined): label is ChipLabel =>
	Boolean(label?.text) && !label!.painted && label!.bottom > chip.top && label!.top < chip.bottom;

/**
 * The first chip whose neighbouring plain text starts within 2.5px of it, or under it, as
 * [earlier text, later text].
 * @pure
 */
export function touchingPair(chips: ChipNeighbours[]): [string, string] | undefined {
	for (const chip of chips.filter(chipSized)) {
		const { after, before } = chip;
		if (plainBeside(chip, after) && after.left - chip.right < closest)
			return [chip.text, after.text];
		if (plainBeside(chip, before) && chip.left - before.right < closest)
			return [before.text, chip.text];
	}
	return undefined;
}

/** What the next rung must correct in the drawn markup, if anything. */
export async function defectFailure(page: Page): Promise<string | undefined> {
	const boxes = await emptyIconBoxes(page);
	if (boxes >= fewBoxes)
		return boxes + ' empty boxes stand where icons belong: draw each icon as an inline SVG shape.';
	const pair = touchingPair(await chipNeighbours(page));
	if (pair)
		return (
			'"' +
			pair[0] +
			'" touches "' +
			pair[1] +
			'"' +
			': leave at least 6px between a chip and the text beside it.'
		);
	const [covered] = await coveredTexts(page);
	if (covered)
		return (
			'"' +
			covered[0] +
			'" lies under "' +
			covered[1] +
			'"' +
			': give each text its own space, and no box a fixed height or offset its text outgrows.'
		);
	const [spilled] = await spilledTexts(page);
	return spilled
		? '"' +
				spilled[0] +
				'" spills ' +
				spilled[1] +
				'px out of its box' +
				': give the box room for its text, with padding, and no fixed height.'
		: undefined;
}
