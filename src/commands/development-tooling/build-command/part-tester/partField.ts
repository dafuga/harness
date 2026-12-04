// @harness-uid u_kw7hf3onif
import { colourParts } from './partLook';
import type { FieldRead, StyleFacts, StyleRing } from './partStyle.types';

/* global document, getComputedStyle */
/*
 * In-page functions, like partStyle: what a field draws beyond its box. One reading serves the
 * approved artboard at the contract stage and the built part in the tester.
 */

/** Inputs that draw a box, a knob or a button: they show neither a placeholder nor typed text. */
const drawn = /^(hidden|checkbox|radio|range|color|file|image|button|submit|reset)$/;
const typed = (el: Element): el is HTMLInputElement | HTMLTextAreaElement =>
	el.localName === 'textarea' ||
	(el.localName === 'input' && !drawn.test(el.getAttribute('type') ?? ''));
const tidy = (text: string | null) => (text ?? '').replace(/\s+/g, ' ').trim();
const whole = (part: number) => Math.round(part);
const naming = ['aria-label', 'title', 'placeholder', 'alt'];

/**
 * A computed colour as red, green, blue and alpha. Read from its text where that is exact: a
 * canvas rounds a see-through colour, and a ring is 16 percent of a token's colour.
 */
function parts(colour: string): number[] {
	const numbers = (colour.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
	const scale = colour.startsWith('color(srgb ') ? 255 : Number(colour.startsWith('rgb'));
	if (!scale || numbers.length < 3) return colourParts(colour);
	return [...numbers.slice(0, 3).map((part) => part * scale), numbers[3] ?? 1];
}

/** A colour as a person sees it once it lies on white. */
const onWhite = ([red, green, blue, alpha]: number[]) =>
	`rgb(${[red, green, blue].map((part) => whole(part * alpha + 255 * (1 - alpha))).join(',')})`;

/** The colour a field draws its placeholder in, while it shows one. */
function placeholderColour(el: Element): string | undefined {
	if (!typed(el) || !tidy(el.getAttribute('placeholder')) || el.value) return undefined;
	const style = getComputedStyle(el, '::placeholder');
	const [red, green, blue, alpha] = parts(style.color);
	return onWhite([red, green, blue, alpha * (parseFloat(style.opacity) || 0)]);
}

/** Pure: the ring a computed shadow draws: one that only spreads, with no offset, blur or inset. */
export function shadowRing(shadow: string): StyleRing | undefined {
	for (const one of shadow.split(/,(?![^(]*\))/).map((layer) => layer.trim())) {
		const hit = /^(.+?) 0px 0px 0px ([\d.]+)px$/.exec(one);
		if (!hit || /inset/.test(one) || !(Number(hit[2]) > 0)) continue;
		const [red, green, blue, alpha] = parts(hit[1]);
		if (alpha < 0.02) continue;
		const solid = `rgb(${[red, green, blue].map(whole).join(',')})`;
		const mixed = alpha < 0.995 ? { solid, share: Math.round(alpha * 100) } : {};
		return { width: Number(hit[2]), colour: onWhite([red, green, blue, alpha]), ...mixed };
	}
	return undefined;
}

/**
 * The outline of a field that holds the focus: a browser draws its own around a focused field
 * unless the page takes it away, so a focused field always says which it is.
 */
function focusOutline(el: Element): string | undefined {
	if (document.activeElement !== el) return undefined;
	const { outlineStyle, outlineWidth, outlineColor } = getComputedStyle(el);
	if (outlineStyle === 'none' || !(parseFloat(outlineWidth) > 0)) return 'none';
	const [red, green, blue] = parts(outlineColor).map(whole);
	return `${outlineStyle} ${parseFloat(outlineWidth)}px rgb(${red},${green},${blue})`;
}

/** What a field draws beyond its box: its placeholder's colour, a ring, a focused one's outline. */
export function fieldStyle(el: Element): StyleFacts {
	if (!typed(el) && el.localName !== 'select') return {};
	const [placeholder, ring] = [placeholderColour(el), shadowRing(getComputedStyle(el).boxShadow)];
	const outline = focusOutline(el);
	return {
		...(placeholder ? { placeholder } : {}),
		...(ring ? { ring } : {}),
		...(outline ? { outline } : {})
	};
}

/**
 * A field of the approved artboard: the name its attributes give it, first of aria-label, title,
 * placeholder and alt as the design tree of a plan names it, the placeholder it holds, and
 * whether the artboard draws it with the focus in it. Null for any other element.
 */
export function fieldRead(el: Element): FieldRead | null {
	if (!typed(el)) return null;
	const placeholder = tidy(el.getAttribute('placeholder'));
	return {
		name: naming.map((key) => tidy(el.getAttribute(key))).find(Boolean) ?? '',
		...(placeholder ? { placeholder } : {}),
		...(document.activeElement === el ? { focused: true as const } : {})
	};
}
