// @harness-uid u_kw7hf3onif
import { seenControls } from './partControls';
import { shownBox } from './partLook';
import type { CopiedRow, LayoutCopy, LayoutMark } from './partLayout.types';
import { seenTexts } from './partVisibility';
import type { WantedRow } from './partVisibility.types';

/* global document */
/* In-page functions, like partVisibility: bundled into one script and run inside Chromium. */

const fold = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
const isCount = (row: WantedRow) => /^\d+$/.test(row.value.trim());

/** The element that draws a copy and where it is, in words a worker can find it by. */
function place(el: Element | undefined): string {
	if (!el) return 'in the page';
	const box = el.getBoundingClientRect();
	const name = el.tagName.toLowerCase() + (el.classList[0] ? `.${el.classList[0]}` : '');
	return `<${name}> at ${Math.round(box.left)},${Math.round(box.top)}`;
}

/** Every element that shows one row verbatim: exact text, or control of that exact name. */
function shown(root: Element, row: WantedRow): (Element | undefined)[] {
	const wanted = fold(row.value);
	if (row.kind === 'text')
		return seenTexts(root)
			.filter((entry) => !entry.hidden && fold(entry.text) === wanted)
			.map((entry) => entry.el);
	const role = row.role === 'link' ? 'button' : row.role;
	return seenControls(root)
		.filter((control) => !control.hidden && control.role === role && fold(control.name) === wanted)
		.map((control) => control.el);
}

function shownBottom(root: Element, own: string): number | null {
	if (!own) return null;
	const bottoms = [...root.querySelectorAll(own)].flatMap((el) => {
		const box = shownBox(el);
		return box ? [box[3]] : [];
	});
	return bottoms.length ? Math.round(Math.max(...bottoms)) : null;
}

/**
 * For each shared layout part a page must use: the named rows of that part the page draws outside
 * the shared component (bare numeric counts are left out so page counters never read as a copied
 * nav bar). The component's own elements are told by the scoped style class Svelte gives them.
 */
export function layoutCopies(layouts: LayoutMark[]): LayoutCopy[] {
	const root = document.querySelector('#part') ?? document.body;
	return layouts.map(({ name, target, marks, rows, bottom }) => {
		const own = marks.map((mark) => `.${mark}`).join(',');
		const named = rows.filter((row) => !isCount(row));
		const copies = named.flatMap((row): CopiedRow[] => {
			const drawn = shown(root, row);
			const outside = own ? drawn.filter((el) => !el?.closest(own)) : drawn.slice(1);
			const label = row.kind === 'text' ? `"${row.value}"` : `${row.role} "${row.value}"`;
			return outside.slice(0, 1).map((el) => ({ row: label, where: place(el) }));
		});
		const edge =
			bottom === undefined ? {} : { edge: { expected: bottom, seen: shownBottom(root, own) } };
		return { name, target, rows: named.length, marked: Boolean(own), copies, ...edge };
	});
}
