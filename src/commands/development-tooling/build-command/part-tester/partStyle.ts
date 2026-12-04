// @harness-uid u_kw7hf3onif
import { fieldStyle } from './partField';
import { declaredTokens, tokenColour } from './partIcon';
import { closeBoxes, colourParts, shownBox, textHolder } from './partLook';
import { ownText } from './partShape';
import type { StyleBorder, StyleEdge, StyleFacts, StyleFragments } from './partStyle.types';
import type { StyleSide } from './partStyle.types';
import { linePieces, typeFacts } from './partType';
import { shapeFill } from './shapeFill';

/* global document, getComputedStyle */
/*
 * In-page functions, like partLook. One reading serves both sides: the approved artboard at the
 * contract stage and the built part in the tester, so a style is never judged against a
 * differently measured one.
 */

const sides: StyleSide[] = ['top', 'right', 'bottom', 'left'];
const corners = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
const tenth = (value: string) => Math.round(parseFloat(value) * 10) / 10 || 0;
const tidy = (text: string | null) => (text ?? '').replace(/\s+/g, ' ').trim();

/** A colour as a person sees it once it lies on white. */
export const onWhite = ([red, green, blue, alpha]: number[]) =>
	`rgb(${[red, green, blue].map((part) => Math.round(part * alpha + 255 * (1 - alpha))).join(',')})`;

/** The sides of a border a person sees, as one edge when all four are drawn alike. */
function borderOf(style: CSSStyleDeclaration): StyleBorder | undefined {
	const drawn = sides.flatMap((side): [StyleSide, StyleEdge][] => {
		const line = style.getPropertyValue(`border-${side}-style`);
		const width = tenth(style.getPropertyValue(`border-${side}-width`));
		const colour = colourParts(style.getPropertyValue(`border-${side}-color`));
		if (/none|hidden/.test(line) || width <= 0 || colour[3] < 0.1) return [];
		return [[side, { width, line, colour: onWhite(colour) }]];
	});
	if (!drawn.length) return undefined;
	const first = drawn[0][1];
	const alike = drawn.every(([, edge]) => JSON.stringify(edge) === JSON.stringify(first));
	return drawn.length === 4 && alike ? first : Object.fromEntries(drawn);
}

/** The largest corner radius in pixels, or 'pill' when every corner is half the height or more. */
function radiusOf(style: CSSStyleDeclaration, width: number, height: number) {
	const radii = corners.map((corner) => {
		const [value] = style.getPropertyValue(`border-${corner}-radius`).split(' ');
		const share = (parseFloat(value) / 100) * Math.min(width, height);
		return (value.endsWith('%') ? share : parseFloat(value)) || 0;
	});
	if (Math.max(...radii) < 0.5) return undefined;
	return Math.min(...radii) >= height / 2 ? 'pill' : Math.round(Math.max(...radii) * 10) / 10;
}

/** The box an element paints: its size, background, border, corners and padding; none when it paints none. */
export function boxFacts(el: Element): StyleFacts {
	const style = getComputedStyle(el);
	const { width, height } = el.getBoundingClientRect();
	const fill = colourParts(style.backgroundColor);
	const plain = style.backgroundImage === 'none' && fill[3] >= 0.02;
	const border = borderOf(style);
	if ((!plain && !border) || width < 1 || height < 1) return {};
	const radius = radiusOf(style, width, height);
	const padding = sides.map((side) => Math.round(tenth(style.getPropertyValue(`padding-${side}`))));
	const padded = padding.some(Boolean) ? { padding } : {};
	return {
		...{ width: Math.round(width), height: Math.round(height) },
		...(plain ? { background: onWhite(fill) } : {}),
		...(border ? { border } : {}),
		...(radius ? { radius } : {}),
		...padded,
		...fragmentFacts(el, style, padded)
	};
}

/** An inline box on several lines: its pieces, and the corners and padding of each when cloned. */
function fragmentFacts(
	el: Element,
	style: CSSStyleDeclaration,
	padded: Pick<StyleFacts, 'padding'>
): Pick<StyleFacts, 'fragments'> {
	const pieces = linePieces(el, style);
	if (!pieces) return {};
	const { count, clone } = pieces;
	const radius: StyleFragments['radius'] = radiusOf(style, pieces.width, pieces.height);
	const whole = clone ? { ...(radius ? { radius } : {}), ...padded } : {};
	return { fragments: { count, clone, ...whole } };
}

/** How an element draws text: its colour on white, its size, weight, tracking and line height. */
function textFacts(el: Element): StyleFacts {
	return { colour: onWhite(colourParts(getComputedStyle(el).color)), ...typeFacts(el) };
}

/** A text of an artboard read for its type alone: how its element sets it, and its line pieces. */
export function textType(el: Element): StyleFacts {
	const { fragments } = boxFacts(el);
	return { ...typeFacts(el), ...(fragments ? { fragments } : {}) };
}

/** What one element of the approved artboard draws: its box, and its own text; nothing when neither. */
export function styleFacts(el: Element): StyleFacts | null {
	const facts = { ...boxFacts(el), ...fieldStyle(el), ...(ownText(el) ? textFacts(el) : {}) };
	return Object.keys(facts).length ? facts : null;
}

/** The approved artboard: the style of every element under the body, in document order. */
export const designStyles = (): (StyleFacts | null)[] =>
	[...document.body.querySelectorAll('*')].map(styleFacts);

/** The style of the first of the given elements that paints a box. */
function firstBox(candidates: Element[]): StyleFacts {
	for (const el of candidates) {
		const facts = boxFacts(el);
		if (facts.width) return facts;
	}
	return {};
}

/**
 * The built part's root: the first element a person can see that paints a box and holds every
 * text the part shows, else the first element a person can see.
 */
export function rootStyle(part: Element): StyleFacts | null {
	const shown = [...part.querySelectorAll('*')].filter((el) => shownBox(el));
	const words = tidy(part.textContent);
	const painted = shown.find((el) => boxFacts(el).width && tidy(el.textContent) === words);
	const root = painted ?? shown[0];
	if (!root) return null;
	return { ...boxFacts(root), ...fieldStyle(root), ...(ownText(root) ? textFacts(root) : {}) };
}

/**
 * The style of a built text row: its text as the deepest element holding it draws it, and the
 * box of that element or of a chip around the same words.
 */
export function textStyle(root: Element, value: string): StyleFacts | undefined {
	const holder = textHolder(root, value);
	if (!holder) return undefined;
	const words = tidy(holder.textContent);
	const heading = holder.closest('h1,h2,h3,h4,h5,h6,[role=heading]');
	if (holder === heading) return { ...boxFacts(holder), ...textFacts(holder) };
	const around: Element[] = [];
	for (
		let el = holder.parentElement;
		el && el !== root && root.contains(el);
		el = el.parentElement
	) {
		if (tidy(el.textContent) !== words) break;
		around.push(el);
		if (el === heading) break;
	}
	return { ...firstBox([holder, ...around]), ...textFacts(holder) };
}

/**
 * The style of a built control: the box it draws, or one drawn closely inside or around it, and
 * its text as the element holding its name draws it.
 */
export function controlStyle(control: Element, root: Element, value: string): StyleFacts {
	const holder = textHolder(control, value) ?? control;
	const named = tidy(control.textContent) ? textFacts(holder) : {};
	const { around, close } = closeBoxes(control, root);
	return { ...firstBox([control, ...close, ...around]), ...fieldStyle(control), ...named };
}

/**
 * Every token the page's style sheets declare that is a colour, with its value on white: the
 * approved artboard's own tokens, or the app theme a built part is rendered in.
 */
export const themeTokens = (): Record<string, string> =>
	Object.fromEntries(
		declaredTokens().flatMap((name) => {
			const colour = tokenColour(name, document.body, colourParts);
			return colour ? [[name, onWhite(colour)]] : [];
		})
	);

/**
 * The colour of every fill a person can see in the part, of at least 16 square pixels, on white:
 * the background colour of a box, and the fill of an svg shape over the area it covers. Read to
 * find a colour the design paints, never to refuse one it does not.
 */
export function fillColours(part: Element): string[] {
	const seen = new Set<string>();
	for (const el of part.querySelectorAll('*')) {
		const edges = shownBox(el);
		if (!edges) continue;
		const area = (edges[2] - edges[0]) * (edges[3] - edges[1]);
		const { background } = boxFacts(el);
		const shape = background ? undefined : shapeFill(el);
		if (background && area >= 16) seen.add(background);
		if (shape && area * shape.share >= 16) seen.add(onWhite(shape.colour));
	}
	return [...seen];
}
