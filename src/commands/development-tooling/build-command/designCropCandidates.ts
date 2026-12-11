// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import { ExpectedCliError } from '../../../core/errors';
import type { CropRect, Edges, Elements, Measured } from './designCropCandidates.types';
const opaqueSelector =
	'iframe,webview,embed,object,canvas,video,[data-opaque],[data-remote],[data-embedded],.remote,.remote-page,.embedded-page,.browser-viewport,.webview';
/** Runs inside the page: raw boxes of every element and of each run of text lying directly inside it. */
function measureRendered(opaqueSel: string) {
	const doc = globalThis.document;
	const bodyIndex = new Map(Array.from(doc.body.querySelectorAll('*')).map((el, i) => [el, i]));
	const dialogs = '[role="dialog"],[role="alertdialog"],dialog[open],[aria-modal="true"]';
	const open = Array.from(doc.body.querySelectorAll(dialogs)).filter((el) => el.checkVisibility());
	const root = open.at(-1) ?? doc.body;
	const all = [...(root === doc.body ? [] : [root]), ...root.querySelectorAll('*')];
	const index = new Map(all.map((el, i) => [el, i]));
	const box = ({ left, top, right, bottom }: DOMRect) => ({ left, top, right, bottom });
	const run = (node: ChildNode) => {
		const range = doc.createRange();
		range.selectNodeContents(node);
		return { text: node.textContent ?? '', box: box(range.getBoundingClientRect()) };
	};
	const clear = (colour: string) => /^transparent$|^rgba\(.*,\s*0\)$|\/\s*0\)$/.test(colour);
	const paintStyle = (el: Element) => {
		const s = globalThis.getComputedStyle(el);
		const edged = parseFloat(s.borderTopWidth) > 0 && !clear(s.borderTopColor);
		if (!edged && clear(s.backgroundColor) && s.backgroundImage === 'none') return '';
		const bg = clear(s.backgroundColor) ? 'none' : s.backgroundColor;
		return `bg:${bg};fg:${s.color};border:${edged ? s.borderTopColor : 'none'}`;
	};
	const flows = (el: Element) =>
		globalThis.getComputedStyle(el).overflowY === 'visible' &&
		Array.from(el.children).every((c) => globalThis.getComputedStyle(c).display === 'inline');
	const attribute = (el: Element, key: string) => (el.getAttribute(key) ?? '').slice(0, 160);
	const named = (el: Element) => ['aria-label', 'title', 'placeholder', 'alt'].map((k) => attribute(el, k)).find(Boolean) ?? '';
	const roleOf = (el: Element) => el.getAttribute('role') ?? (el.matches('button[aria-haspopup="listbox"],button[aria-haspopup="menu"]') ? 'combobox' : '');
	const measure = (el: Element) => {
		const style = paintStyle(el),
			cs = globalThis.getComputedStyle(el),
			rect = box(el.getBoundingClientRect());
		return {
			docIndex: bodyIndex.get(el) ?? -1,
			shown: !el.parentElement?.closest('svg') && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }),
			parent: index.get(el.parentElement!) ?? -1,
			tag: el.tagName.toLowerCase(),
			role: roleOf(el),
			label: named(el),
			placeholder: attribute(el, 'placeholder'),
			mixed: el.children.length > 0,
			painted: Boolean(style),
			style,
			opaque: el.matches(opaqueSel),
			wordless: !(el.textContent ?? '').trim(),
			plain: !el.querySelector('svg,img,input,select,textarea,canvas,video'),
			clips: cs.overflowY !== 'visible',
			position: cs.position,
			box: rect,
			ink: (el.textContent ?? '').trim() && flows(el) ? run(el).box : rect,
			loose: Array.from(el.childNodes).filter((n) => n.nodeType === 3).map(run)
		};
	};
	return { width: globalThis.innerWidth, height: globalThis.innerHeight, items: all.map(measure) };
}
/** Letters that a tight line height lets hang outside a box: it and the boxes around it grow to hold them. */
function holdLetters(items: Measured) {
	for (let i = items.length - 1; i >= 0; i--) {
		const { box, ink, parent, shown } = items[i];
		const top = Math.min(box.top, ink.top),
			bottom = Math.max(box.bottom, ink.bottom);
		const up = shown && parent >= 0 && !items[parent].clips ? items[parent] : undefined;
		// Only an element lying inside its parent passes its letters on: a menu hung outside does not stretch it.
		if (up && box.top >= up.box.top && box.bottom <= up.box.bottom)
			Object.assign(up.ink, {
				top: Math.min(up.ink.top, top),
				bottom: Math.max(up.ink.bottom, bottom)
			});
		Object.assign(box, { top, bottom });
	}
}
/** Cuts every box down to what the design shows of it, inside the artboard and each ancestor that clips its overflow. Returns the boxes cut short. */
function showVisible(items: Measured, board: Edges) {
	const frames: Edges[] = [],
		short = new Set<Edges>();
	const trim = (box: Edges, frame: Edges) => {
		const left = Math.max(box.left, frame.left),
			top = Math.max(box.top, frame.top);
		const part = { left, top, right: Math.min(box.right, frame.right), bottom: 0 };
		part.bottom = Math.min(box.bottom, frame.bottom);
		// Less than a pixel lost is rounding, not clipping.
		const lost = [left - box.left, top - box.top, box.right - part.right, box.bottom - part.bottom];
		if (lost.some((side) => side >= 1)) short.add(box);
		Object.assign(box, part);
	};
	for (const [i, item] of items.entries()) {
		let up = item.parent;
		// A box taken out of the flow is clipped only from the positioned ancestor it is placed in.
		while (item.position === 'absolute' && up >= 0 && items[up].position === 'static')
			up = items[up].parent;
		const frame = item.position === 'fixed' || up < 0 ? board : frames[up];
		trim(item.box, frame);
		frames[i] = item.clips ? item.box : frame;
		for (const run of item.loose) trim(run.box, frames[i]);
	}
	return short;
}
/** The whole-pixel part of a box lying inside the artboard, if any: every pixel it reaches into, or with `painted` the pixels the browser paints it in, each edge at the nearest pixel line. */
export function clipped(b: Edges, width: number, height: number, painted = false): CropRect | undefined {
	const [low, high] = painted ? [Math.round, Math.round] : [Math.floor, Math.ceil];
	const [x, y] = [Math.max(0, low(b.left)), Math.max(0, low(b.top))];
	const rect = { x, y, width: Math.min(width, high(b.right)) - x, height: 0 };
	rect.height = Math.min(height, high(b.bottom)) - y;
	return rect.width > 0 && rect.height > 0 ? rect : undefined;
}
const clean = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 140);
/** Whether a box up to a button's height is painted and holds one label with nothing but icons beside it. */
function pill(items: Measured, index: number) {
	const { shown, painted, box, loose } = items[index];
	const inside = items.filter((item) => item.parent === index && !item.wordless);
	const runs = loose.filter((run) => run.text.trim()).length;
	const single = inside.length + runs === 1 && inside.every((item) => !item.mixed && !item.painted);
	return shown && painted && single && box.bottom - box.top <= 64;
}
/** A box filling its parent to within a border's width is cut as that parent, so the border comes with it. */
function framed(items: Measured, index: number): number {
	let at = index;
	for (let up = items[at].parent; up >= 0 && items[up].shown; up = items[up].parent) {
		const outer = items[up].box,
			box = items[at].box;
		const gaps = [box.left - outer.left, box.top - outer.top];
		gaps.push(outer.right - box.right, outer.bottom - box.bottom);
		if (gaps.some((gap) => gap < 0 || gap > 2)) break;
		at = up;
	}
	return at;
}
/** Whether a box up to a button's height is a control drawn of plain painted shapes, such as a switch or a meter. */
function shapes(items: Measured, index: number) {
	if (index < 0) return false;
	const { shown, painted, wordless, plain, box } = items[index];
	return shown && painted && wordless && plain && box.bottom - box.top <= 64;
}
/** The element whose box one is cut as: the control it is a shape of or the pill it labels, then any frame it fills. */
function cutFrom(items: Measured, index: number): number {
	let at = index;
	// A switch's knob or a meter's fill is no part alone: a painted shape inside such a control is cut as the control.
	while (items[at].painted && items[at].wordless && shapes(items, items[at].parent))
		at = items[at].parent;
	const up = items[at].parent;
	const label = up >= 0 && !items[at].wordless && pill(items, up);
	return framed(items, label ? up : at);
}
const opaqueLabelPattern = /\b(?:remote|embedded)\s+(?:page|content|browser|view|viewport|screen|frame)\b/i;
const isOpaqueFlag = (opaque: boolean | undefined, label: string) =>
	opaque || opaqueLabelPattern.test(label) ? { opaque: true as const } : {};
export async function renderedCropBoxes(page: Page, painted?: boolean) {
	const { width, height, items } = await page.evaluate(measureRendered, opaqueSelector);
	holdLetters(items);
	const short = showVisible(items, { left: 0, top: 0, right: width, bottom: height });
	const rows: Elements = [];
	const ids = new Map<number, string>();
	const clip = (b: Edges) => clipped(b, width, height, painted);
	const add = (row: Omit<Elements[number], 'size' | 'rect'>, rect: CropRect) => {
		const size = [rect.width, rect.height].map((v) => Math.max(8, Math.round(v / 8) * 8));
		rows.push({ ...row, size: size.join('x'), rect });
	};
	for (const [i, { shown, tag, role, label, loose, ...item }] of items.entries()) {
		const cut = items[cutFrom(items, i)];
		const rect = clip(cut.box);
		if (!shown || !rect) continue;
		const id = 'e' + ((item.docIndex >= 0 ? item.docIndex : i) + 1);
		ids.set(i, id);
		let up = item.parent;
		while (up >= 0 && !ids.has(up)) up = items[up].parent;
		const text = clean(loose.map((l) => l.text).join(' '));
		const held = clean(item.placeholder);
		const named = { tag, role, label, ...(held ? { placeholder: held } : {}) };
		const row = { id, parent: ids.get(up) ?? '-', ...named, text, painted: cut.painted, style: cut.style, ...isOpaqueFlag(item.opaque, label) };
		add({ ...row, trimmed: short.has(cut.box) }, rect);
		// Text sharing its element with child elements can be selected without them.
		const runs = loose
			.map((l) => ({ text: clean(l.text), box: pill(items, i) ? item.box : l.box }))
			.map((l) => ({ text: l.text, box: clip(l.box), trimmed: short.has(l.box) }))
			.filter((l) => item.mixed && l.text && l.box);
		const run = { parent: id, tag: 'text', role: '', label: '', painted: false };
		for (const { box, ...l } of runs) add({ ...run, ...l, id: 't' + rows.length }, box!);
	}
	return rows;
}
/** A field's name as the plan reads it: with its placeholder, when that is another text. */
const labelled = ({ label, placeholder }: Elements[number]) =>
	placeholder && placeholder !== label ? `${label} (placeholder: ${placeholder})` : label;
export function elementText(elements: Elements) {
	return [
		'id|parent|tag|role|accessible label|visible text|rough size',
		...elements.map((e) =>
			[e.id, e.parent, e.tag, e.role, labelled(e), e.text, e.size]
				.map((s) => s.replaceAll('|', '/'))
				.join('|')
		)
	].join('\n');
}
/** The smallest rectangle holding every given one. */
export function rectUnion(known: CropRect[]): CropRect {
	const x = Math.min(...known.map((r) => r.x)),
		y = Math.min(...known.map((r) => r.y));
	return {
		x,
		y,
		width: Math.max(...known.map((r) => r.x + r.width)) - x,
		height: Math.max(...known.map((r) => r.y + r.height)) - y
	};
}
/** The rectangles a selection is cut from: one around all its elements, or one each when they lie apart. */
export function elementBoxes(elements: Elements, ids: string[], separate = false): CropRect[] {
	const boxes = ids.map((id) => elements.find((e) => e.id === id)?.rect);
	if (!ids.length || new Set(ids).size !== ids.length || boxes.some((b) => !b))
		throw new ExpectedCliError('Select distinct IDs from the primary design element inventory.');
	const known = boxes.filter((b): b is CropRect => Boolean(b));
	return separate ? known : [rectUnion(known)];
}
