// @harness-uid u_kw7hf3onif
import { metBy, seenControls } from './partControls';
import type { ControlReading, MarkedControl } from './partInteract.types';
import type { Edges, WantedRow } from './partVisibility.types';

/* global document, getComputedStyle */
/* In-page functions of the interaction render: bundled into one script and run inside Chromium. */

const clickable = /^(button|checkbox|switch|radio|tab)$/;
const held = ['aria-checked', 'aria-pressed', 'aria-selected', 'aria-expanded'];
const mark = 'data-part-try';

/** What a control holds as its state: its aria state, else whether its box is ticked. */
const stateOf = (el: Element): string | null => {
	const aria = held.map((name) => el.getAttribute(name)).find((value) => value !== null);
	const box = (el as HTMLInputElement).checked;
	return aria ?? (typeof box === 'boolean' ? String(box) : null);
};

const disabledOf = (el: Element) =>
	(el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true';

/**
 * Mark the controls the rows name that a person can click, in the mounted part: each carries the
 * place of its row. A row with no such control in the part is left out.
 */
export function markControls(rows: WantedRow[]): MarkedControl[] {
	const root = document.querySelector('#part') ?? document.body;
	for (const old of root.querySelectorAll(`[${mark}]`)) old.removeAttribute(mark);
	const controls = seenControls(root);
	return rows.flatMap((row, index) => {
		const found = row.kind === 'control' ? metBy(controls, row)[0] : undefined;
		const el = found?.el;
		if (!el || !found || !clickable.test(found.role) || el.hasAttribute(mark)) return [];
		el.setAttribute(mark, String(index));
		const stateful = held.some((name) => el.hasAttribute(name)) || found.role === 'checkbox';
		return [{ index, role: found.role, name: found.name, disabled: disabledOf(el), stateful }];
	});
}

/** Scroll a marked control to the middle of the page and say how it stands now. */
export function reading(index: number, reveal = false): ControlReading | null {
	const el = document.querySelector(`[${mark}="${index}"]`);
	if (!el) return null;
	if (reveal) el.scrollIntoView({ block: 'center', inline: 'center' });
	const { left, top, right, bottom } = el.getBoundingClientRect();
	const style = getComputedStyle(el);
	const drawn = style.display !== 'none' && style.visibility !== 'hidden' && +style.opacity > 0;
	const [x, y] = [globalThis.scrollX, globalThis.scrollY];
	return {
		state: stateOf(el),
		disabled: disabledOf(el),
		edges: [left, top, right, bottom] as Edges,
		doc: [left + x, top + y, right + x, bottom + y] as Edges,
		hidden: !drawn || right <= left || bottom <= top
	};
}
