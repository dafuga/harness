// @harness-uid u_kw7hf3onif
import type { DesignSight } from './designSight.types';
import { partBoxes } from './partBoxes';
import { iconPaint } from './iconPaint';
import { fieldRead } from './partField';
import { seenIcons } from './partIcon';
import { controlLook, designLooks, partLook, textLook } from './partLook';
import { partExtent, sideways } from './partSideways';
import { controlStyle, designStyles, fillColours, rootStyle } from './partStyle';
import { textStyle, textType, themeTokens } from './partStyle';
import {
	boxesHidden,
	clippedEdges,
	findText,
	seenTexts,
	sightText,
	textHidden,
	valuePattern
} from './partVisibility';
import type { Edges, PageSight, SeenControl, Sighting, WantedRow } from './partVisibility.types';

/* global document */
/* In-page functions, like partVisibility: bundled into one script and run inside Chromium. */

/** The role a person's assistive tool reports; a link and a button are both "button" here. */
export function controlRole(el: Element): string {
	const type = (el.getAttribute('type') ?? 'text').toLowerCase();
	const inputs: Record<string, string> = {
		...{ checkbox: 'checkbox', radio: 'radio', range: 'slider', number: 'spinbutton' },
		...{ button: 'button', submit: 'button', reset: 'button', image: 'button', hidden: '' }
	};
	const tags: Record<string, string> = {
		...{ a: 'button', button: 'button', summary: 'button', select: 'combobox' },
		...{ textarea: 'textbox', input: inputs[type] ?? 'textbox' }
	};
	const role = el.getAttribute('role')?.trim().split(/\s+/)[0] ?? tags[el.localName] ?? '';
	return { link: 'button', searchbox: 'textbox' }[role] ?? role;
}

/** The accessible name: labelled-by, aria-label, a label element, then content, then hints. */
export function controlName(el: Element): string {
	const tidy = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
	const ids = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
	const labelled = ids.map((id) => tidy(document.getElementById(id)?.textContent)).join(' ');
	const field = el as HTMLInputElement;
	const labels = [...(field.labels ?? [])].map((label) => tidy(label.textContent)).join(' ');
	const content = /^(input|select|textarea)$/.test(el.localName) ? '' : tidy(el.textContent);
	const hints = [el.getAttribute('title'), el.getAttribute('placeholder'), el.getAttribute('alt')];
	const named = [
		labelled,
		tidy(el.getAttribute('aria-label')),
		labels,
		content,
		...hints.map(tidy)
	];
	return named.find(Boolean) ?? '';
}

/** Every control a person can reach: it, or the label drawn for it, must be visible. */
export function seenControls(root: Element): SeenControl[] {
	const found: SeenControl[] = [];
	for (const el of root.querySelectorAll('*')) {
		const role = controlRole(el);
		if (!role || /^(presentation|none|img|group|list|listitem|status)$/.test(role)) continue;
		const faces = [el, ...((el as HTMLInputElement).labels ?? [])];
		const hidden = faces.map((face) => boxesHidden([face.getBoundingClientRect()], face));
		const shown = hidden.findIndex((reason) => !reason);
		const face = faces[Math.max(0, shown)];
		const inert = el.closest('[aria-hidden="true"],[inert]') ? 'aria-hidden' : '';
		found.push({
			role,
			name: controlName(el),
			hidden: inert || (shown < 0 ? hidden[0] : ''),
			edges: clippedEdges([face.getBoundingClientRect()], face),
			el
		});
	}
	return found;
}

const wantedRole = (row: WantedRow) => (row.role === 'link' ? 'button' : (row.role ?? ''));

/** The controls that meet a wanted row: its role, a name that carries its name, and reachable. */
export const metBy = (controls: SeenControl[], row: WantedRow) =>
	controls.filter(
		(control) =>
			valuePattern(row.value).test(control.name) &&
			control.role === wantedRole(row) &&
			!control.hidden
	);

/** A wanted control: one with its role whose name carries the wanted name, and reachable. */
export function sightControl(controls: SeenControl[], row: WantedRow): Sighting {
	const role = wantedRole(row);
	const named = controls.filter((control) => valuePattern(row.value).test(control.name));
	const matches = metBy(controls, row);
	const count = matches.length;
	if (count) return { ok: true, seen: 'found', edges: matches[0].edges, count };
	const near = named.find((control) => control.role === role) ?? named[0];
	const others = controls.map((control) => `${control.role} "${control.name}"`).slice(0, 4);
	const miss = (control: SeenControl) =>
		control.role === role
			? `the ${role} is hidden: ${control.hidden}`
			: `"${control.name}" is a ${control.role}, not a ${role}`;
	const none = `no control with that name; controls here: ${others.join(', ') || 'none'}`;
	const seen = near ? miss(near) : none;
	return { ok: false, seen, edges: near?.edges ?? null, count };
}

/** One look at the page: each wanted row, each loose value, and the box of what was rendered. */
export function sightPage(rows: WantedRow[], values: string[], loose: string[] = []): PageSight {
	const root = document.querySelector('#part') ?? document.body;
	const texts = seenTexts(root);
	const controls = seenControls(root);
	// A field the design draws with the focus in it is read, and pictured, focused.
	for (const row of rows.filter((wanted) => wanted.look?.focused))
		(metBy(controls, row)[0]?.el as HTMLElement | undefined)?.focus();
	const shown = texts.filter((entry) => !entry.hidden);
	const reachable = controls.filter((control) => !control.hidden);
	const boxes = [...root.children].map((child) => child.getBoundingClientRect());
	return {
		rows: rows.map((row) => {
			const paint = row.look?.paint;
			if (row.kind === 'text') {
				const style = textStyle(root, row.value);
				return { ...sightText(texts, row.value), ...textLook(root, row, paint), style };
			}
			const el = metBy(controls, row)[0]?.el;
			const style = el && controlStyle(el, root, row.value);
			const look = el ? { look: controlLook(el, root, paint), style } : {};
			return { ...sightControl(controls, row), ...look };
		}),
		values: values.map((value) => {
			if (findText(shown, value)) return 'text';
			return reachable.some((control) => valuePattern(value).test(control.name)) ? 'name' : '';
		}),
		valueTimes: values.map((value) => {
			const named = reachable.filter((control) => valuePattern(value).test(control.name));
			return sightText(shown, value).count || named.length;
		}),
		built: clippedEdges(boxes, document.documentElement),
		root: rootStyle(root),
		colours: fillColours(root),
		texts: shown.map((entry) => entry.text),
		struck: loose.map((value) => {
			const once = sightText(texts, value).count === 1;
			return (once && textLook(root, { value }).look?.struck) ?? null;
		}),
		...partLook(root, (svg) => iconPaint(svg, root)),
		...partBoxes(root),
		...sideways(root),
		...partExtent(root)
	};
}

/** Nothing is drawn over the middle of the element: a person sees it, not what covers it. */
function onTop(el: Element | undefined, [left, top, right, bottom]: Edges): boolean {
	const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
	// Outside the viewport nothing answers: the artboard is read at the size it declares.
	return !hit || !el || el.contains(hit) || hit.contains(el);
}

/**
 * An approved artboard as the tester reads a built part: its visible texts and its controls,
 * without those another layer covers, such as the app's bars under a full-screen page.
 */
export function designSight(): DesignSight {
	const worded = /[\p{L}\p{N}]/u;
	const round = (edges: Edges) => edges.map((edge) => Math.round(edge)) as Edges;
	const texts = seenTexts(document.body).flatMap(({ text, hidden, edges, el }) =>
		!hidden && edges && worded.test(text) && onTop(el, edges)
			? [{ text, edges: round(edges), ...(el ? { style: textType(el) } : {}) }]
			: []
	);
	const controls = seenControls(document.body).flatMap(({ role, name, hidden, edges, el }) =>
		!hidden && edges && worded.test(name) && onTop(el, edges)
			? [{ role, text: name, edges: round(edges) }]
			: []
	);
	const drawn = (el: Element) => {
		const edges = clippedEdges([el.getBoundingClientRect()], el);
		return edges && onTop(el, edges) ? edges : null;
	};
	const icons = seenIcons(document.body, drawn, true).filter((icon) => icon.points);
	return { texts, controls, icons };
}

/** The approved artboard: each element that is a field, in document order; null for any other. */
export const designFields = () =>
	[...document.body.querySelectorAll('*')].map((el) => fieldRead(el));

export { designLooks, designStyles, seenTexts, sightText, textHidden, themeTokens };
export { layoutCopies } from './partLayoutCopy';
