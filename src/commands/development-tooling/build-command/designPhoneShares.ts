// @harness-uid u_kw7hf3onif
import type { ContractRow, PartRows, PhoneFacts, PhoneShare } from './buildPartRows.types';
import type { PlanPart } from './buildTask.types';

const fold = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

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

/** Whether `inner` is built into `outer`, directly or through the sections between them. */
function within(outer: PlanPart, inner: PlanPart, all: PlanPart[], depth = 0): boolean {
	if (inner.usedBy.includes(outer.name)) return true;
	const parents = all.filter((part) => inner.usedBy.includes(part.name));
	return depth < all.length && parents.some((part) => within(outer, part, all, depth + 1));
}

const isNumber = (tokens: string[]) => tokens.length === 1 && /^\d+$/.test(tokens[0]);

/** Vertical phone band of a section from its non-numeric rows, or none when it has none. */
function phoneBand(
	section: string,
	rows: ContractRow[],
	base: string[][]
): [number, number] | null {
	const ys = rows.flatMap((row, index) =>
		!isNumber(words(row.value)) && base[index].includes(section)
			? [row.box.y, row.box.y + row.box.height]
			: []
	);
	return ys.length ? [Math.min(...ys), Math.max(...ys)] : null;
}

const nearBand = (row: ContractRow, band: [number, number] | null) =>
	band !== null && row.box.y + row.box.height >= band[0] - 40 && row.box.y <= band[1] + 40;

/**
 * Pure: the sections that own each phone row. A row belongs to the section that claims it most
 * surely; sections built into one another share it. A row two unrelated sections claim alike
 * could stand for either, so neither owns it and only the page is judged on it. A bare numeric
 * badge outside its owner's own phone band that also appears inside another section's phrase is
 * left unowned for the page to judge.
 */
export function phoneOwners(parts: PartRows[], sections: PlanPart[], rows: ContractRow[]) {
	const desk = sections.map((section) => {
		const own = parts.find((part) => part.part === section.name);
		return (own?.rows ?? []).map((row) => words(row.value));
	});
	const base = rows.map((row) => {
		const claims = desk.map((own) => phoneClaim(own, words(row.value)));
		const best = Math.max(0, ...claims);
		const owners = sections.filter((_, index) => best > 0 && claims[index] === best);
		const nested = owners.every((one) =>
			owners.every(
				(other) => one === other || within(one, other, sections) || within(other, one, sections)
			)
		);
		return nested ? owners.map((section) => section.name) : [];
	});
	const bands = new Map(
		sections.map((section) => [section.name, phoneBand(section.name, rows, base)])
	);
	return rows.map((row, index) => {
		const tokens = words(row.value);
		const owners = base[index];
		const [num] = tokens;
		if (!owners.length || !isNumber(tokens) || !num) return owners;
		if (owners.some((name) => nearBand(row, bands.get(name) ?? null))) return owners;
		const ownerParts = sections.filter((section) => owners.includes(section.name));
		const elsewhere = sections.some(
			(section, i) =>
				!owners.includes(section.name) &&
				ownerParts.every(
					(owner) => !within(owner, section, sections) && !within(section, owner, sections)
				) &&
				desk[i].some((own) => own.includes(num))
		);
		return elsewhere ? [] : owners;
	});
}

/**
 * Pure: a section's share of the phone artboard: the rows it owns, and its desktop rows the
 * phone leaves out. A desktop row stays when a phone row that is its own, or nobody's, holds
 * its words; one seen only inside another section's row is left out here.
 */
export function sectionShare(part: PartRows, drawn: ContractRow[], owners: string[][]) {
	const rows = drawn.filter((_, index) => owners[index].includes(part.part));
	const kept = (value: string) =>
		drawn.some(
			(row, index) =>
				fold(row.value).includes(fold(value)) &&
				(!owners[index].length || owners[index].includes(part.part))
		);
	const absent = [...new Set(part.rows.filter((row) => !kept(row.value)).map((row) => row.id))];
	return { rows, absent } satisfies Pick<PhoneFacts, 'rows' | 'absent'>;
}

/** Pure: the sections that draw rows of the page's phone artboard, each with the rows it owns. */
export function pageShares(sections: PlanPart[], drawn: ContractRow[], owners: string[][]) {
	return sections.flatMap((section): PhoneShare[] => {
		const ids = drawn.filter((_, index) => owners[index].includes(section.name)).map((r) => r.id);
		return ids.length ? [{ part: section.name, rows: [...new Set(ids)] }] : [];
	});
}
