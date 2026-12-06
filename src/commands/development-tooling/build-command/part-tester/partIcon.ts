// @harness-uid u_kw7hf3onif
import type { IconLook, PaintSeen, SeenIcon } from './partIcon.types';
import type { Edges } from './partVisibility.types';
import { shapeColours } from './shapeFill';

/* global document, getComputedStyle */
/* In-page functions, like partLook: one reading serves the artboard and the built part. */

const shapes = 'path,circle,ellipse,line,polyline,polygon,rect';
const longest = 280;
const tenth = (value: number) => Math.round(value * 10) / 10;

/** The points an svg's visible shapes draw, on the screen. */
function drawnPoints(svg: Element): number[][] {
	const frame = svg.getBoundingClientRect();
	const unit = Math.max(frame.width, frame.height) / 16 || 1;
	const drawn: number[][] = [];
	for (const shape of svg.querySelectorAll<SVGGeometryElement>(shapes)) {
		const style = getComputedStyle(shape);
		const blank = style.fill === 'none' && style.stroke === 'none';
		const matrix = shape.getScreenCTM?.();
		const length = blank || style.display === 'none' ? 0 : shape.getTotalLength();
		if (!matrix || !length) continue;
		const scale = Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c));
		const steps = Math.min(64, Math.max(2, Math.round((length * scale) / unit)));
		for (let at = 0; at <= steps; at++) {
			const { x, y } = shape.getPointAtLength((length * at) / steps).matrixTransform(matrix);
			drawn.push([x, y]);
		}
	}
	return drawn;
}

/** An svg's markup without what does not draw: classes, styles and space between its tags. */
function markOf(svg: Element): string | undefined {
	const mark = svg.outerHTML
		.replace(/\s(class|style|xmlns|aria-hidden|focusable)="[^"]*"/g, '')
		.replace(/>\s+</g, '><')
		.replace(/\s*\/?><\/(path|circle|ellipse|line|polyline|polygon|rect)>/g, '/>')
		.replace(/\s+/g, ' ');
	return mark.length <= longest ? mark : undefined;
}

/**
 * The colour a person sees an icon in, on white: that of most of the line its shapes draw, a
 * shape's stroke before its fill. `currentColor` is the text colour where the shape stands.
 */
export function iconColour(svg: Element, parts: (colour: string) => number[]): string | undefined {
	const lengths = new Map<string, number>();
	for (const shape of svg.querySelectorAll<SVGGeometryElement>(shapes)) {
		const style = getComputedStyle(shape);
		const stroked = style.stroke !== 'none' && parseFloat(style.strokeWidth) > 0;
		const said = stroked ? style.stroke : style.fill;
		const own = /currentcolor/i.test(said) ? style.color : said;
		const [red, green, blue, alpha] = said === 'none' ? [0, 0, 0, 0] : parts(own);
		if (alpha < 0.05 || style.display === 'none') continue;
		const mixed = [red, green, blue].map((part) => Math.round(part * alpha + 255 * (1 - alpha)));
		const colour = `rgb(${mixed.join(',')})`;
		lengths.set(colour, (lengths.get(colour) ?? 0) + shape.getTotalLength());
	}
	return [...lengths].sort((one, other) => other[1] - one[1])[0]?.[0];
}

const iconDataName = (svg: Element) => {
	const raw = svg.getAttribute('data-icon')?.trim();
	return raw ? { name: raw } : {};
};

/**
 * An svg as an icon: its outline in hundredths of the box around what it draws, its markup and
 * the box it is laid out in; with `parts`, the colours it is drawn in too.
 */
export function iconLook(svg: Element, parts?: (colour: string) => number[]): IconLook | undefined {
	const drawn = drawnPoints(svg);
	if (!drawn.length) return undefined;
	const [xs, ys] = [drawn.map(([x]) => x), drawn.map(([, y]) => y)];
	const [left, top] = [Math.min(...xs), Math.min(...ys)];
	const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
	const side = Math.max(width, height) || 1;
	const points = drawn.flatMap(([x, y]) => [
		Math.round(((x - left + (side - width) / 2) / side) * 100),
		Math.round(((y - top + (side - height) / 2) / side) * 100)
	]);
	const [mark, colour] = [markOf(svg), parts && iconColour(svg, parts)];
	const all = colour ? [...svg.querySelectorAll<SVGElement>(shapes)].flatMap(shapeColours) : [];
	const others = [...new Set(all)].filter((other) => other !== colour);
	const drawnIn = { ...(colour ? { colour } : {}), ...(others.length ? { others } : {}) };
	const frame = svg.getBoundingClientRect();
	const size = { width: tenth(frame.width), height: tenth(frame.height) };
	return { points, ...iconDataName(svg), ...(mark ? { mark } : {}), ...drawnIn, size };
}

/** Whether an element is an icon of its own: an svg that is not drawn inside another. */
export const isIcon = (el: Element) =>
	el.tagName.toLowerCase() === 'svg' && !el.parentElement?.closest('svg');

/** The words drawn with an icon: those of the nearest box under the root that holds any. */
function wordsBy(svg: Element, root: Element): string | undefined {
	for (let el = svg.parentElement; el && el !== root; el = el.parentElement) {
		const words = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
		if (words) return words.length > 48 ? `${words.slice(0, 45)}...` : words;
	}
	return undefined;
}

/**
 * Every icon under a root that `shown` gives a box a person can see; `words` adds its words, and
 * `paint` what else is read of it: its colour, and the box painted around it.
 */
export function seenIcons(
	root: Element,
	shown: (el: Element) => Edges | null,
	words = false,
	paint?: (svg: Element) => Partial<SeenIcon>
): SeenIcon[] {
	return [...root.querySelectorAll('svg')].filter(isIcon).flatMap((svg) => {
		const edges = shown(svg);
		const round = edges?.map((edge) => Math.round(edge)) as Edges | undefined;
		const by = words ? wordsBy(svg, root) : undefined;
		return round
			? [{ edges: round, ...iconLook(svg), ...paint?.(svg), ...(by ? { by } : {}) }]
			: [];
	});
}

/** A colour a person can see, as its four parts; nothing for a clear one. */
function ground(colour: string, parts: (colour: string) => number[]): number[] | undefined {
	const read = parts(colour);
	return read[3] >= 0.05 ? read : undefined;
}

const alike = (one: number[], other: number[]) =>
	one.slice(0, 3).every((part, at) => Math.abs(part - other[at]) <= 2) &&
	Math.abs(one[3] - other[3]) <= 0.02;

/** What a custom property paints as a background where the host stands; nothing when no colour. */
export function tokenColour(name: string, host: Element, parts: (colour: string) => number[]) {
	const probe = document.createElement('span');
	probe.style.backgroundColor = `var(${name})`;
	host.append(probe);
	const colour = ground(getComputedStyle(probe).backgroundColor, parts);
	probe.remove();
	return colour;
}

/** Every custom property a style sheet of the page declares, in the order they are declared. */
export function declaredTokens(): string[] {
	const names = new Set<string>();
	const walk = (rules: CSSRuleList) => {
		for (const rule of rules) {
			const { style, cssRules } = rule as Partial<CSSStyleRule & CSSGroupingRule>;
			for (const name of style ?? []) if (name.startsWith('--')) names.add(name);
			if (cssRules) walk(cssRules);
		}
	};
	for (const sheet of document.styleSheets) {
		try {
			walk(sheet.cssRules);
		} catch {
			// A sheet of another origin cannot be read: its tokens are not the design's.
		}
	}
	return [...names];
}

/** A colour with a hue, however faint: a grey surface is left to the shared controls. */
const hued = ([red, green, blue]: number[]) =>
	Math.max(red, green, blue) - Math.min(red, green, blue) > 25.5;

/**
 * The artboard: for an element, the tokens whose colour is exactly its own background. Only
 * tokens with a hue are kept: a tint, a status colour, the primary colour.
 */
export function designPaints(parts: (colour: string) => number[]) {
	const table = declaredTokens().flatMap((name) => {
		const colour = tokenColour(name, document.body, parts);
		return colour && hued(colour) ? [{ name, colour }] : [];
	});
	return (el: Element): string[] => {
		const style = getComputedStyle(el);
		const own = style.backgroundImage === 'none' && ground(style.backgroundColor, parts);
		return own ? table.filter(({ colour }) => alike(colour, own)).map(({ name }) => name) : [];
	};
}

/** The built part: which of the wanted tokens paint one of the boxes that hold a row. */
export function paintSeen(
	boxes: Element[],
	wanted: string[],
	parts: (colour: string) => number[]
): PaintSeen {
	const grounds = boxes.flatMap((el) => {
		const { backgroundColor } = getComputedStyle(el);
		const colour = ground(backgroundColor, parts);
		return colour ? [{ colour, said: backgroundColor }] : [];
	});
	const known = wanted.map((name) => ({
		name,
		colour: tokenColour(name, boxes[0].parentElement ?? boxes[0], parts)
	}));
	const painted = known.filter(
		({ colour }) => colour && grounds.some((own) => alike(own.colour, colour))
	);
	return {
		painted: painted.map(({ name }) => name),
		unknown: known.filter(({ colour }) => !colour).map(({ name }) => name),
		...(grounds.length ? { ground: grounds[0].said } : {})
	};
}
