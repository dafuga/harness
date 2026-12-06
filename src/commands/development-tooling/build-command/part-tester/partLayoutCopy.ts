// @harness-uid u_kw7hf3onif
import { seenControls } from './partControls';
import type { CopiedRow, LayoutCopy, LayoutMark } from './partLayout.types';
import { seenTexts, valuePattern } from './partVisibility';
import type { WantedRow } from './partVisibility.types';

/* global document */
/* In-page functions, like partVisibility: bundled into one script and run inside Chromium. */

/** The element that draws a copy and where it is, in words a worker can find it by. */
function place(el: Element | undefined): string {
	if (!el) return 'in the page';
	const box = el.getBoundingClientRect();
	const name = el.tagName.toLowerCase() + (el.classList[0] ? `.${el.classList[0]}` : '');
	return `<${name}> at ${Math.round(box.left)},${Math.round(box.top)}`;
}

/** Every element that shows one row to a person: its text, or the control of that name. */
function shown(root: Element, row: WantedRow): (Element | undefined)[] {
	const like = valuePattern(row.value);
	if (row.kind === 'text')
		return seenTexts(root)
			.filter((entry) => !entry.hidden && like.test(entry.text))
			.map((entry) => entry.el);
	const role = row.role === 'link' ? 'button' : row.role;
	return seenControls(root)
		.filter((control) => !control.hidden && control.role === role && like.test(control.name))
		.map((control) => control.el);
}

/**
 * For each shared layout part a page must use: the rows of that part the page draws outside the
 * shared component. The component's own elements are told by the scoped style class Svelte gives
 * them or the component name its elements declare, so a row found under no such element is a
 * copy drawn by someone else. A component with neither has no mark: then only a second showing
 * of a row counts.
 */
export function layoutCopies(layouts: LayoutMark[]): LayoutCopy[] {
	const root = document.querySelector('#part') ?? document.body;
	const all = [...new Set(layouts.flatMap((layout) => layout.marks))].join(',');
	return layouts.map(({ name, target, marks, rows }) => {
		const own = marks.join(',');
		const copies = rows.flatMap((row): CopiedRow[] => {
			const drawn = shown(root, row);
			const outside = own
				? drawn.filter((el) => !el?.closest(all))
				: (all ? drawn.filter((el) => !el?.closest(all)) : drawn).slice(1);
			const label = row.kind === 'text' ? `"${row.value}"` : `${row.role} "${row.value}"`;
			return outside.slice(0, 1).map((el) => ({ row: label, where: place(el) }));
		});
		return { name, target, rows: rows.length, marked: Boolean(own), copies };
	});
}
