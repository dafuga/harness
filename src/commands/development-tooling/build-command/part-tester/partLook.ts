// @harness-uid u_kw7hf3onif
import { designPaints, iconLook, isIcon, paintSeen, seenIcons } from './partIcon';
import type { ElementLook, LookBorder, LookFill, PartLookSight, SeenLook } from './partLook.types';
import { drawnShape, textShape } from './partShape';
import { clippedEdges, valuePattern } from './partVisibility';
import type { Edges } from './partVisibility.types';

/* global document, getComputedStyle */
/*
 * In-page functions, like partVisibility. One reading serves both sides: the approved artboard
 * at the contract stage and the built part in the tester, so a look is never judged against a
 * differently measured one.
 */

let ink: CanvasRenderingContext2D | null | undefined;
const known = new Map<string, number[]>();

/** A computed colour as red, green, blue (0 to 255) and alpha (0 to 1), whatever its notation. */
export function colourParts(colour: string): number[] {
	const before = known.get(colour);
	if (before) return before;
	ink ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
	if (!ink) return [0, 0, 0, 0];
	ink.clearRect(0, 0, 1, 1);
	ink.fillStyle = 'transparent';
	ink.fillStyle = colour;
	ink.fillRect(0, 0, 1, 1);
	const [red, green, blue, alpha] = ink.getImageData(0, 0, 1, 1).data;
	known.set(colour, [red, green, blue, alpha / 255]);
	return known.get(colour)!;
}

/** The fill a person sees once the colour lies on white: a strong hue, none, or neither. */
export function fillOf([red, green, blue, alpha]: number[]): LookFill | undefined {
	const [r, g, b] = [red, green, blue].map((part) => part * alpha + 255 * (1 - alpha));
	const max = Math.max(r, g, b);
	const spread = max - Math.min(r, g, b);
	if (alpha < 0.1 || spread <= 25.5) return 'none';
	if (alpha < 0.5 || spread < 63.75) return undefined;
	const turn = [((g - b) / spread) % 6, (b - r) / spread + 2, (r - g) / spread + 4];
	return { hue: Math.round(turn[[r, g, b].indexOf(max)] * 60 + 360) % 360 };
}

/** The border a person sees: dashed or solid when at least three sides are drawn. */
export function borderOf(style: CSSStyleDeclaration): LookBorder {
	const drawn = ['top', 'right', 'bottom', 'left']
		.map((side) => ({
			line: style.getPropertyValue(`border-${side}-style`),
			width: parseFloat(style.getPropertyValue(`border-${side}-width`)),
			alpha: colourParts(style.getPropertyValue(`border-${side}-color`))[3]
		}))
		.filter(({ line, width, alpha }) => !/none|hidden/.test(line) && width > 0 && alpha >= 0.1);
	if (drawn.filter(({ line }) => /dashed|dotted/.test(line)).length >= 3) return 'dashed';
	return drawn.length >= 3 ? 'solid' : 'none';
}

/** A line through an element's text: its own, or an ancestor's that reaches it, up to the root. */
export function struckThrough(start: Element, root: Element): boolean {
	for (let el: Element | null = start; el && root.contains(el); el = el.parentElement) {
		const style = getComputedStyle(el);
		if (style.textDecorationLine.includes('line-through')) return true;
		// A decoration is not carried into an inline block, a float or an absolutely placed box.
		const apart = /^inline-/.test(style.display) || /absolute|fixed/.test(style.position);
		if (apart || style.float !== 'none') return false;
	}
	return false;
}

/** What one element shows, in the artboard or in a built part. */
export function elementLook(el: Element, root: Element): ElementLook {
	const style = getComputedStyle(el);
	const border = borderOf(style);
	const plain = style.backgroundImage === 'none';
	const fill = plain ? fillOf(colourParts(style.backgroundColor)) : undefined;
	const surface = border !== 'none' || style.boxShadow !== 'none';
	const shape = drawnShape([el, ...el.querySelectorAll('*')]);
	const drawn = { ...textShape(el), ...(shape ? { shape } : {}) };
	return { struck: struckThrough(el, root), border, ...(fill ? { fill } : {}), surface, ...drawn };
}

/** The approved artboard: every element under the body in document order, as `e<index + 1>`. */
export function designLooks(): ElementLook[] {
	const paints = designPaints(colourParts);
	return [...document.body.querySelectorAll('*')].map((el) => {
		const [icon, paint] = [isIcon(el) ? iconLook(el, colourParts) : undefined, paints(el)];
		const more = { ...(icon ? { icon } : {}), ...(paint.length ? { paint } : {}) };
		return { ...elementLook(el, document.body), ...more };
	});
}

/** The box of an element a person can see, or null: laid out, not clipped away, not see-through. */
export function shownBox(el: Element): Edges | null {
	const edges = clippedEdges([el.getBoundingClientRect()], el);
	if (!edges || edges[2] - edges[0] < 2 || edges[3] - edges[1] < 2) return null;
	if (getComputedStyle(el).visibility !== 'visible') return null;
	let opacity = 1;
	for (let at: Element | null = el; at; at = at.parentElement)
		opacity *= parseFloat(getComputedStyle(at).opacity);
	return opacity < 0.05 ? null : edges;
}

const tidy = (text: string | null) => (text ?? '').replace(/\s+/g, ' ').trim();

/** The deepest element under the root a person can see that holds all of a wanted text. */
export function textHolder(root: Element, value: string): Element | undefined {
	const pattern = valuePattern(value);
	let found: Element | undefined;
	for (const el of root.querySelectorAll('*')) {
		if (found && !found.contains(el)) continue;
		if (el.closest('script,style,template,noscript,title') || !shownBox(el)) continue;
		if (pattern.test((el.textContent ?? '').replace(/\s+/g, ' ').trim())) found = el;
	}
	return found;
}

/** The look of a wanted text: of the deepest element a person can see that holds all of it. */
export function textLook(
	root: Element,
	{ value }: { value: string },
	paint?: string[]
): { look?: SeenLook } {
	const pattern = valuePattern(value);
	const found = textHolder(root, value);
	if (!found) return {};
	// Size and lines are this text's only when the element holds nothing but it.
	const whole = new RegExp(`^${pattern.source}$`, 'iu').test(tidy(found.textContent));
	const shape = { struck: struckThrough(found, root), ...(whole ? textShape(found) : {}) };
	return { look: { ...shape, ...paintLook([found], root, paint) } };
}

/**
 * The tokens painted behind a row: on its element, on a box that holds its words and no others,
 * or on one of the other boxes given.
 */
export function paintLook(boxes: Element[], root: Element, wanted?: string[]) {
	if (!wanted?.length) return {};
	const words = tidy(boxes[0].textContent);
	const around: Element[] = [];
	for (let el = boxes[0].parentElement; el && root.contains(el); el = el.parentElement) {
		if (!words || tidy(el.textContent) !== words) break;
		around.push(el);
	}
	return { paint: paintSeen([...boxes, ...around], wanted, colourParts) };
}

const strong = (fill?: LookFill): fill is { hue: number } => typeof fill === 'object';

/** A control's look with the box it draws, when one of the given elements draws one. */
function withShape(look: SeenLook, candidates: Element[]): SeenLook {
	const shape = drawnShape(candidates);
	return shape ? { ...look, shape } : look;
}

/** The boxes drawn within 8px of a control on every side: around it, and inside it. */
export function closeBoxes(control: Element, root: Element) {
	const box = control.getBoundingClientRect();
	const near = (el: Element) => {
		const other = el.getBoundingClientRect();
		const gaps = [other.left - box.left, other.top - box.top, other.right - box.right];
		return [...gaps, other.bottom - box.bottom].every((gap) => Math.abs(gap) <= 8);
	};
	const around: Element[] = [];
	for (let el = control.parentElement; el && el !== root && near(el); el = el.parentElement)
		around.push(el);
	const inside = [...control.querySelectorAll('*')].filter((el) => shownBox(el));
	return { around, inside, close: inside.filter(near) };
}

/**
 * The look of a control: its own, or that of a box drawn within 8px of it on every side, around
 * it or inside it (a hit area around a chip, a chip inside a hit area). `hues` also holds every
 * strong fill inside it, such as the track of a switch.
 */
export function controlLook(control: Element, root: Element, wanted?: string[]): SeenLook {
	const { around, inside, close } = closeBoxes(control, root);
	const looks = [control, ...around, ...close].map((el) => elementLook(el, root));
	const fills = looks.map((look) => look.fill);
	const deep = inside.map((el) => elementLook(el, root).fill);
	const border =
		looks.find((look) => look.border === 'dashed') ?? looks.find((look) => look.border !== 'none');
	const hues = [...fills, ...deep].filter(strong).map((own) => own.hue);
	const none = fills.every((own) => own === 'none') ? ('none' as const) : undefined;
	const fill = fills.find(strong) ?? none;
	const drawn = { border: border?.border ?? 'none', ...(fill ? { fill } : {}) };
	const paint = paintLook([control, ...around, ...close], root, wanted);
	return withShape({ ...drawn, hues: [...new Set(hues)], ...paint }, [
		control,
		...inside,
		...around
	]);
}

/** The boxes, strong fills and icons of everything a person can see in the part. */
export function partLook(root: Element, paint?: (svg: Element) => object): PartLookSight {
	const surfaces: Edges[] = [];
	const fills = new Set<number>();
	for (const el of root.querySelectorAll('*')) {
		const edges = shownBox(el);
		if (!edges) continue;
		const style = getComputedStyle(el);
		const colour = colourParts(style.backgroundColor);
		const boxed = borderOf(style) !== 'none' || style.boxShadow !== 'none' || colour[3] >= 0.5;
		if (boxed) surfaces.push(edges.map((edge) => Math.round(edge)) as Edges);
		const fill = style.backgroundImage === 'none' ? fillOf(colour) : undefined;
		if (strong(fill) && (edges[2] - edges[0]) * (edges[3] - edges[1]) >= 16) fills.add(fill.hue);
	}
	return { surfaces, fills: [...fills], icons: seenIcons(root, shownBox, false, paint) };
}
