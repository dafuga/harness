// @harness-uid u_kw7hf3onif
import type { Edges, SeenText, Sighting } from './partVisibility.types';

/* global document, getComputedStyle, NodeFilter, scrollX, scrollY */
/*
 * These functions run inside the page: partSightScript bundles them into one script, so they
 * use only each other and the DOM. `textHidden` is the one decision of what a person can see.
 */

/** The alpha of a computed colour: 0 is fully transparent. */
export function colourAlpha(colour: string): number {
	const parts =
		/\(([^)]*)\)/
			.exec(colour)?.[1]
			.split(/[\s,/]+/)
			.filter(Boolean) ?? [];
	if (colour === 'transparent') return 0;
	if (parts.length < 4) return 1;
	const alpha = parts[parts.length - 1];
	return alpha.endsWith('%') ? parseFloat(alpha) / 100 : parseFloat(alpha);
}

/** Why nothing painted in this element can be seen, or '' when paint is not the obstacle. */
export function paintHidden(start: Element): string {
	const style = getComputedStyle(start);
	if (style.visibility !== 'visible') return `visibility: ${style.visibility}`;
	if (parseFloat(style.fontSize) < 1) return 'font size 0';
	const fill = style.getPropertyValue('-webkit-text-fill-color') || style.color;
	if (colourAlpha(fill) < 0.05) return 'transparent text colour';
	let opacity = 1;
	for (let el: Element | null = start; el; el = el.parentElement)
		opacity *= parseFloat(getComputedStyle(el).opacity);
	return opacity < 0.05 ? 'opacity 0' : '';
}

/** The area an element's own clip-path or clip leaves of it, when it sets one. */
export function shapeClip(el: Element, style: CSSStyleDeclaration): Edges | null {
	const box = el.getBoundingClientRect();
	const inset = /^inset\(([^)]*)\)/.exec(style.clipPath)?.[1].split(' round ')[0];
	const rect = /^rect\(([^)]*)\)/.exec(style.clip)?.[1];
	if (inset) {
		const sides = inset.trim().split(/\s+/);
		const [top, right = top, bottom = top, left = right] = sides;
		const px = (value: string, size: number) =>
			value.endsWith('%') ? (parseFloat(value) / 100) * size : parseFloat(value);
		return [
			box.left + px(left, box.width),
			box.top + px(top, box.height),
			box.right - px(right, box.width),
			box.bottom - px(bottom, box.height)
		];
	}
	if (rect && style.position !== 'static' && style.position !== 'relative') {
		const [top, right, bottom, left] = rect.split(/[\s,]+/).map((value) => parseFloat(value));
		const edge = (value: number, other: number) => (Number.isNaN(value) ? other : value);
		return [
			box.left + edge(left, 0),
			box.top + edge(top, 0),
			box.left + edge(right, box.width),
			box.top + edge(bottom, box.height)
		];
	}
	return null;
}

/** The area an element's overflow lets its content show in; scrolling areas clip nothing. */
export function overflowClip(el: Element, style: CSSStyleDeclaration): Edges | null {
	const clips = (value: string) => value === 'hidden' || value === 'clip';
	if (style.display === 'inline' || !(clips(style.overflowX) || clips(style.overflowY)))
		return null;
	const box = el.getBoundingClientRect();
	const left = box.left + el.clientLeft;
	const top = box.top + el.clientTop;
	return [
		clips(style.overflowX) ? left : -Infinity,
		clips(style.overflowY) ? top : -Infinity,
		clips(style.overflowX) ? left + el.clientWidth : Infinity,
		clips(style.overflowY) ? top + el.clientHeight : Infinity
	];
}

/** What is left of some boxes once every ancestor has clipped them; null when they have no area. */
export function clippedEdges(rects: DOMRect[], start: Element): Edges | null {
	const real = rects.filter((rect) => rect.width > 0 && rect.height > 0);
	if (!real.length) return null;
	let edges: Edges = [
		Math.min(...real.map((rect) => rect.left)),
		Math.min(...real.map((rect) => rect.top)),
		Math.max(...real.map((rect) => rect.right)),
		Math.max(...real.map((rect) => rect.bottom))
	];
	const cut = (clip: Edges | null) => {
		if (!clip) return;
		edges = [
			Math.max(edges[0], clip[0]),
			Math.max(edges[1], clip[1]),
			Math.min(edges[2], clip[2]),
			Math.min(edges[3], clip[3])
		];
	};
	// An absolutely placed box is not clipped by the static ancestors below its containing block.
	let free = '';
	for (let el: Element | null = start; el; el = el.parentElement) {
		const style = getComputedStyle(el);
		cut(shapeClip(el, style));
		const escapes = free === 'fixed' || (free === 'absolute' && style.position === 'static');
		if (!escapes) {
			cut(overflowClip(el, style));
			if (free === 'absolute') free = '';
		}
		if (style.position === 'fixed' || (style.position === 'absolute' && free !== 'fixed'))
			free = style.position;
	}
	return edges;
}

/** Why a person cannot see what these boxes of an element hold, or '' when they can. */
export function boxesHidden(rects: DOMRect[], parent: Element): string {
	const edges = clippedEdges(rects, parent);
	const tiny = parseFloat(getComputedStyle(parent).fontSize) < 1;
	if (!edges) return tiny ? 'font size 0' : 'not laid out (display: none or no size)';
	const paint = paintHidden(parent);
	if (paint) return paint;
	const width = Math.round(Math.max(0, edges[2] - edges[0]));
	const height = Math.round(Math.max(0, edges[3] - edges[1]));
	if (width < 2 || height < 2) return `clipped to ${width}x${height} px`;
	if (edges[2] + scrollX <= 0 || edges[3] + scrollY <= 0) return 'placed off the page';
	return '';
}

/** The visibility decision: why a person cannot see this text node, or '' when they can. */
export function textHidden(node: Text): string {
	const range = document.createRange();
	range.selectNodeContents(node);
	return boxesHidden([...range.getClientRects()], node.parentElement!);
}

/** Fields that draw a box, a knob or a swatch: the value they hold is never drawn as text. */
const drawnFields = new Set(['checkbox', 'radio', 'range', 'color', 'file', 'image']);

/** Every text of the page in reading order: text nodes, and what a field shows. */
export function seenTexts(root: Element): SeenText[] {
	const texts: SeenText[] = [];
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
		const parent = node.parentElement;
		const text = node.data.replace(/\s+/g, ' ').trim();
		if (!text || !parent || parent.closest('script,style,template,noscript,title')) continue;
		const range = document.createRange();
		range.selectNodeContents(node);
		const rects = [...range.getClientRects()];
		const edges = clippedEdges(rects, parent);
		texts.push({ text, hidden: textHidden(node), edges, el: parent });
	}
	return [...texts, ...fieldTexts(root)];
}

/** What each field shows as text: its value, or its placeholder while it is empty. */
function fieldTexts(root: Element): SeenText[] {
	const fields = [...root.querySelectorAll<HTMLInputElement>('input,textarea')];
	return fields.flatMap((field) => {
		const text = (field.value || field.placeholder || '').replace(/\s+/g, ' ').trim();
		if (!text || drawnFields.has(field.type)) return [];
		const rects = [field.getBoundingClientRect()];
		const hidden = field.type === 'hidden' ? 'a hidden field' : boxesHidden(rects, field);
		return [{ text, hidden, edges: clippedEdges(rects, field) }];
	});
}

/** A pattern that finds a value whatever the spacing, never inside a longer word or number. */
export function valuePattern(value: string): RegExp {
	const chars = [...value.replace(/\s+/g, '')];
	const escaped = chars.map((char) => char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
	const word = /[\p{L}\p{N}]/u;
	const before = word.test(chars[0] ?? '') ? '(?<![\\p{L}\\p{N}])' : '';
	const after = word.test(chars[chars.length - 1] ?? '') ? '(?![\\p{L}\\p{N}])' : '';
	return new RegExp(before + escaped.join('\\s*') + after, 'iu');
}

/** Find a value in a run of texts; the edges are those of the texts it spans. */
export function findText(texts: SeenText[], value: string): SeenText | null {
	const joined = texts.map((entry) => entry.text).join(' ');
	const match = valuePattern(value).exec(joined);
	if (!match) return null;
	let offset = 0;
	const hit: SeenText[] = [];
	for (const entry of texts) {
		const end = offset + entry.text.length;
		if (end > match.index && offset < match.index + match[0].length) hit.push(entry);
		offset = end + 1;
	}
	const boxes = hit.flatMap((entry) => (entry.edges ? [entry.edges] : []));
	const edges: Edges | null = boxes.length
		? [
				Math.min(...boxes.map((box) => box[0])),
				Math.min(...boxes.map((box) => box[1])),
				Math.max(...boxes.map((box) => box[2])),
				Math.max(...boxes.map((box) => box[3]))
			]
		: null;
	return { text: match[0], hidden: hit.find((entry) => entry.hidden)?.hidden ?? '', edges };
}

/** A wanted text: seen when the visible texts hold it; else why the page's copy is hidden. */
export function sightText(texts: SeenText[], value: string): Sighting {
	const visible = texts.filter((entry) => !entry.hidden);
	const shown = findText(visible, value);
	const all = new RegExp(valuePattern(value).source, 'giu');
	const count =
		visible
			.map((entry) => entry.text)
			.join(' ')
			.match(all)?.length ?? 0;
	if (shown) return { ok: true, seen: 'visible', edges: shown.edges, count };
	const any = findText(texts, value);
	const seen = any ? `in the markup but hidden: ${any.hidden}` : 'not in the page';
	return { ok: false, seen, edges: any?.edges ?? null, count };
}
