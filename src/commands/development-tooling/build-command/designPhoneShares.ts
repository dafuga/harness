// @harness-uid u_kw7hf3onif
import { boxInside } from './buildLayoutSlot';
import type {
	ContractRow,
	DesignBox,
	PartRows,
	PhoneFacts,
	PhoneShare
} from './buildPartRows.types';
import type { PartIcon } from './part-tester/partIcon.types';
import type { PlanPart } from './buildTask.types';

const fold = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Where `inner` stands in `outer` as whole words in a row; -1 when it does not. */
function runAt(outer: string[], inner: string[]): number {
	if (!inner.length) return -1;
	for (let at = 0; at + inner.length <= outer.length; at++)
		if (inner.every((word, index) => outer[at + index] === word)) return at;
	return -1;
}

/**
 * Pure: how surely a phone row shows a section's own desktop rows. 2: one of them word for word.
 * 1: the row is cut from one of them, at least two words and half of it ('On Home' of 'Show on
 * Home'), or made of several of them and nothing else ('5 of 12 done'). 0: it is not theirs.
 */
export function phoneClaim(desk: string[][], row: string[]): 0 | 1 | 2 {
	if (!row.length) return 0;
	if (desk.some((own) => own.length === row.length && runAt(own, row) === 0)) return 2;
	const cut = desk.some(
		(own) => row.length >= 2 && row.length * 2 >= own.length && runAt(own, row) >= 0
	);
	const made = new Set<number>();
	for (const own of desk) {
		const at = runAt(row, own);
		if (at >= 0) own.forEach((_, index) => made.add(at + index));
	}
	return cut || made.size === row.length ? 1 : 0;
}

/** The elements that are controls: a control row and the text row of its label share an id. */
const controlIds = (rows: ContractRow[]) =>
	new Set(rows.filter((row) => row.kind === 'control').map((row) => row.id));

/** Whether `inner` is built into `outer`, directly or through the sections between them. */
function within(outer: PlanPart, inner: PlanPart, all: PlanPart[], depth = 0): boolean {
	if (inner.usedBy.includes(outer.name)) return true;
	const parents = all.filter((part) => inner.usedBy.includes(part.name));
	return depth < all.length && parents.some((part) => within(outer, part, all, depth + 1));
}

/**
 * Pure: the sections that own each phone row. A row belongs to the section that claims it most
 * surely; sections built into one another share it. A row two unrelated sections claim alike
 * could stand for either, so neither owns it and only the page is judged on it.
 */
export function phoneOwners(parts: PartRows[], sections: PlanPart[], rows: ContractRow[]) {
	const desk = sections.map((section) => {
		const own = parts.find((part) => part.part === section.name)?.rows ?? [];
		const control = controlIds(own);
		// A sentence with a value in a span is claimed whole, or by the runs between its spans.
		const said = (row: ContractRow) => [row.value, ...(row.runs ?? [])].map(words);
		const held = own.filter((row) => control.has(row.id));
		return { held: held.flatMap(said), loose: own.filter((r) => !held.includes(r)).flatMap(said) };
	});
	const control = controlIds(rows);
	// Words the phone writes both loose and as the label in a control: a title goes to a section's
	// loose text and the label to its control. A control is claimed by any of them, as before.
	const both = (row: ContractRow) =>
		row.kind === 'text' &&
		rows.some(
			(other) =>
				other.kind === 'text' &&
				fold(other.value) === fold(row.value) &&
				control.has(other.id) !== control.has(row.id)
		);
	return rows.map((row) => {
		const kind = control.has(row.id) ? 'held' : 'loose';
		const claims = desk.map((own) =>
			phoneClaim(both(row) ? own[kind] : [...own.held, ...own.loose], words(row.value))
		);
		const best = Math.max(0, ...claims);
		const owners = sections.filter((_, index) => best > 0 && claims[index] === best);
		const nested = owners.every((one) =>
			owners.every(
				(other) => one === other || within(one, other, sections) || within(other, one, sections)
			)
		);
		return nested ? owners.map((section) => section.name) : [];
	});
}

/**
 * Pure: whether rows of the phone artboard hold a desktop text: one of them holds it, or its
 * words stand in the texts one after another. The phone artboard is read a text node at a time,
 * so a sentence it draws with a value in a span is several rows there.
 */
export function phoneHolds(rows: ContractRow[], value: string): boolean {
	if (rows.some((row) => fold(row.value).includes(fold(value)))) return true;
	const wanted = words(value);
	const texts = rows.filter((row) => row.kind === 'text');
	return (
		wanted.length > 1 &&
		runAt(
			texts.flatMap((row) => words(row.value)),
			wanted
		) >= 0
	);
}

/**
 * Pure: whether rows of the phone artboard show a desktop row: its text, or, of a line with
 * elements drawn in it, every run of the element's own text. The phone may keep a title and
 * leave out the link drawn before it: only what it shows nothing of must be hidden there.
 */
export function phoneShows(rows: ContractRow[], row: ContractRow): boolean {
	const runs = (row.runs ?? []).filter((run) => words(run).length);
	return (
		phoneHolds(rows, row.value) || (runs.length > 0 && runs.every((run) => phoneHolds(rows, run)))
	);
}

/**
 * Pure: a section's share of the phone artboard: the rows it owns, and its desktop rows the
 * phone leaves out. A desktop row stays when the phone rows that are its own, or nobody's, show
 * it; one seen only inside another section's row is left out here.
 */
export function sectionShare(part: PartRows, drawn: ContractRow[], owners: string[][]) {
	const rows = drawn.filter((_, index) => owners[index].includes(part.part));
	const open = drawn.filter(
		(_, index) => !owners[index].length || owners[index].includes(part.part)
	);
	const gone = part.rows.filter((row) => !phoneShows(open, row));
	const absent = [...new Set(gone.map((row) => row.id))];
	return { rows, absent } satisfies Pick<PhoneFacts, 'rows' | 'absent'>;
}

/** Pure: the sections that draw rows of the page's phone artboard, each with the rows it owns. */
export function pageShares(sections: PlanPart[], drawn: ContractRow[], owners: string[][]) {
	return sections.flatMap((section): PhoneShare[] => {
		const ids = drawn.filter((_, index) => owners[index].includes(section.name)).map((r) => r.id);
		return ids.length ? [{ part: section.name, rows: [...new Set(ids)] }] : [];
	});
}

/** Pure: a shared page-header layout's rows, absent desktop ids, and icons inside its box. */
export function headerShare(
	part: PartRows,
	rows: ContractRow[],
	icons: PartIcon[],
	box: DesignBox
) {
	const kept = new Set(part.rows.filter((row) => phoneShows(rows, row)).map((row) => row.id));
	const absent = [...new Set(part.rows.map((row) => row.id))].filter((id) => !kept.has(id));
	const own = icons.filter((icon) => boxInside(icon.box, box));
	return { rows, absent, ...(own.length ? { icons: own } : {}) };
}

/** Measure the top page-header box of a rendered phone artboard, if visible. */
export function readPhoneHeaderBox(page: { evaluate<T>(fn: () => T): Promise<T> }) {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const dialogs = '[role="dialog"],[role="alertdialog"],dialog[open],[aria-modal="true"],.psheet';
		const open = [...doc.body.querySelectorAll(dialogs)]
			.filter((el) => el.checkVisibility())
			.at(-1);
		const scope = open ?? doc.body;
		const origin = open ? open.getBoundingClientRect().top : 0;
		const hit = [...scope.querySelectorAll('header,[class*="page-head"]')].find((el) => {
			if (!el.checkVisibility({ checkOpacity: true })) return false;
			if (el.closest('nav,aside') || (!open && el.closest(dialogs))) return false;
			const b = el.getBoundingClientRect();
			return b.height >= 32 && b.height <= 140 && b.width >= 200 && b.top - origin <= 48;
		});
		if (!hit) return undefined;
		const b = hit.getBoundingClientRect();
		return {
			x: Math.round(b.x),
			y: Math.round(b.y),
			width: Math.round(b.width),
			height: Math.round(b.height)
		};
	});
}
