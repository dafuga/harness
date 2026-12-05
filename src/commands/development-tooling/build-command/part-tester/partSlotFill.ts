// @harness-uid u_kw7hf3onif
import type { DesignBox, PartSlot } from '../buildPartRows.types';
import type { PartHtml, PartRenderer } from './partTester.types';

/** The attribute of the box the tester passes into a slot while it pictures the part. */
export const slotFillMark = 'data-part-slot';

/**
 * A frame's box is the whole of the part built on it, so its placeholder is that width and height
 * less the padding and borders the frame draws around it, measured as the page is read.
 */
const frameFit = `<script>(() => {
	const fill = document.currentScript.parentElement;
	const sum = (style, sides) => sides.reduce((n, s) => n + (parseFloat(style.getPropertyValue(s)) || 0), 0);
	let [x, y] = [0, 0];
	for (let at = fill.parentElement; at && at.id !== 'part'; at = at.parentElement) {
		const style = getComputedStyle(at);
		x += sum(style, ['padding-left', 'padding-right', 'border-left-width', 'border-right-width']);
		y += sum(style, ['padding-top', 'padding-bottom', 'border-top-width', 'border-bottom-width']);
	}
	fill.style.width = Math.max(0, parseFloat(fill.style.width) - x) + 'px';
	fill.style.height = Math.max(0, parseFloat(fill.style.height) - y) + 'px';
})();</script>`;

/**
 * Pure: the box a slot is filled with: the size the design draws the part that goes there, no
 * text and no border, a dashed outline only. A frame's fits inside the frame's padding and border.
 */
export function slotPlaceholder(slot: PartSlot): string {
	const style = `box-sizing:border-box;flex:none;width:${slot.box.width}px;max-width:100vw;height:${slot.box.height}px;outline:2px dashed #7a8699;outline-offset:-2px`;
	return `<div ${slotFillMark}="${slot.prop}" style="${style}">${slot.frame ? frameFit : ''}</div>`;
}

/**
 * The part's markup with every slot it leaves open filled at the design's size, so the part is
 * pictured at the size the design draws it. What a render passes into a slot itself (the slot
 * render's markers) is kept.
 */
export function slotFillHtml(
	slots: PartSlot[] | undefined,
	html: PartHtml,
	snippet: PartRenderer['snippet']
): PartHtml {
	if (!slots?.length) return html;
	const fills = Object.fromEntries(
		slots.map((slot) => [slot.prop, snippet(slotPlaceholder(slot))])
	);
	return (props) => {
		const defined = Object.fromEntries(
			Object.entries(props).filter(([, value]) => value !== undefined)
		);
		return html({ ...fills, ...defined });
	};
}

/** Pure: where each slot lies in the part's box: the places the picture proof leaves out. */
export const slotMasks = (slots: PartSlot[] | undefined, box: DesignBox | undefined) =>
	box
		? (slots ?? []).map((slot) => ({ ...slot.box, x: slot.box.x - box.x, y: slot.box.y - box.y }))
		: [];
