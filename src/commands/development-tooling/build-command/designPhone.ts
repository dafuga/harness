// @harness-uid u_kw7hf3onif
import { boxInside } from './buildLayoutSlot';
import type {
	BuildRows,
	ContractRow,
	DesignBox,
	PartRows,
	PhoneFacts
} from './buildPartRows.types';
import type { PartIcon } from './part-tester/partIcon.types';
import type { PlanPart } from './buildTask.types';
import type { PhoneDesign, PageSections } from './designPhone.types';
import { drawsDark, inTheme, sizeName, type NarrowSize, type ThemeName } from './designSizes';
import { declaredSize } from './designViewport';
import { pageShares, phoneOwners, phoneShows, sectionShare } from './designPhoneShares';
import { inspectPlanBoard } from './designPlanArtboard';
import { readPageDesign } from './pageDesignManifest';
import type { DesignSeen, DesignSight } from './part-tester/designSight.types';
import { screenFacts } from './part-tester/partPhoneGround';
import { partSightGlobal, partSightScript } from './part-tester/partSightScript';

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const fold = (text: string) => tidy(text).toLowerCase();
const boxOf = ([left, top, right, bottom]: number[]): DesignBox => ({
	...{ x: left, y: top },
	...{ width: right - left, height: bottom - top }
});
/** The letter that starts the row ids of each narrow size's artboard. */
const marks: Record<NarrowSize, string> = { phone: 'p', tablet: 't' };
/** A narrow drawing of a Mac window is no tablet. */
const macBoard = /Mac(?=[A-Z.]|$)/;
const keyed = <Value>(size: NarrowSize, value: Value) =>
	size === 'phone' ? { phone: value } : { tablet: value };

/** Pure: the size an artboard declares, when it is this narrow size's. */
export function narrowView(html: string, size: NarrowSize, path = '') {
	const view = declaredSize(html);
	if (!view || sizeName(view.width) !== size) return undefined;
	return size === 'tablet' && macBoard.test(path) ? undefined : view;
}

/** Pure: the size an artboard declares, when it is a phone's: at most 480 wide. */
export const phoneSize = (html: string) => narrowView(html, 'phone');

/** One approved artboard read by script at its size: its sight, and its first screen as painted. */
async function sighted(root: string, html: string, view: { width: number; height: number }) {
	const script = await partSightScript();
	return inspectPlanBoard(root, html, async (page) => {
		await page.setViewportSize(view);
		const ground = screenFacts(await page.screenshot());
		await page.evaluate(script);
		const sight = await page.evaluate(
			(global) =>
				(globalThis as unknown as Record<string, { designSight(): DesignSight }>)[
					global
				].designSight(),
			partSightGlobal
		);
		const headerBox = await readPhoneHeaderBox(page);
		return { sight, ground, ...(headerBox ? { headerBox } : {}) };
	});
}

/**
 * The approved artboard of a narrow size, read by script: no model is called. It is the first
 * artboard after the desktop one that declares such a size. Whatever stops the reading is a
 * reason, never an error: a size that was not read is looked at at most, and not judged.
 */
export async function readNarrowDesign(
	root: string,
	name: string,
	size: NarrowSize,
	theme: ThemeName = 'light'
): Promise<PhoneDesign> {
	try {
		const design = await readPageDesign(root, name);
		for (const board of design.artboards.slice(1)) {
			const html = await design.tree.read(board.path);
			const view = narrowView(html, size, board.path);
			if (!view) continue;
			if (theme === 'dark' && !drawsDark(html))
				return { reason: `the approved ${size} artboard draws no dark theme` };
			return { ...view, ...(await sighted(root, inTheme(html, theme), view)) };
		}
		return { reason: `the approved design has no ${size} artboard` };
	} catch (error) {
		const said = error instanceof Error ? error.message : String(error);
		return { reason: said.split('\n')[0].trim().slice(0, 240) };
	}
}

export const readPhoneDesign = (root: string, name: string) =>
	readNarrowDesign(root, name, 'phone');

/**
 * Pure: the rows of a phone artboard. Each text and each control is one row, the first time it
 * is shown: a repeated value could stand in for another. A control takes the id of the text
 * drawn inside it, so one element is never judged as two; that label is a row apart from the
 * same words drawn loose, such as a title that names the button below it.
 */
export function phoneRows(sight: DesignSight, mark = marks.phone): ContractRow[] {
	const rows: ContractRow[] = [];
	const held = new Map<string, ContractRow>();
	const inside = (text: DesignBox, { edges: [left, top, right, bottom] }: DesignSeen) =>
		text.x >= left - 2 &&
		text.y >= top - 2 &&
		text.x + text.width <= right + 2 &&
		text.y + text.height <= bottom + 2;
	const label = ({ text, edges }: DesignSeen) =>
		sight.controls.some((own) => fold(own.text) === fold(text) && inside(boxOf(edges), own));
	const add = (seen: DesignSeen, id: string) => {
		const { role, text, edges, style } = seen;
		const key = `${role ?? (label(seen) ? '=' : '')}|${fold(text)}`;
		const first = held.get(key);
		// A badge drawn twice is one row shown twice: the build shows it as often.
		if (first && !role) first.times = (first.times ?? 1) + 1;
		if (first) return;
		const kind = role ? { kind: 'control' as const, role } : { kind: 'text' as const };
		// A text holds how the phone artboard sets it: its own size, weight, tracking and lines.
		const look = style && !role ? { look: { style } } : {};
		rows.push({ id, ...kind, value: tidy(text), box: boxOf(edges), ...look });
		held.set(key, rows.at(-1)!);
	};
	sight.texts.forEach((seen, index) => add(seen, `${mark}${index + 1}`));
	sight.controls.forEach((seen, index) => {
		const drawn = rows.find(
			(row) => row.kind === 'text' && fold(row.value) === fold(seen.text) && inside(row.box, seen)
		);
		add(seen, drawn?.id ?? `${mark}${sight.texts.length + index + 1}`);
	});
	return rows;
}

const phoneIcons = (sight: DesignSight, mark = marks.phone): PartIcon[] =>
	(sight.icons ?? []).flatMap(({ edges, points, mark: drawn, by }, index) =>
		points ? [{ id: `${mark}i${index + 1}`, box: boxOf(edges), points, mark: drawn, by }] : []
	);

function readPhoneHeaderBox(page: { evaluate<T>(fn: () => T): Promise<T> }) {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const dialogs = '[role="dialog"],[role="alertdialog"],dialog[open],[aria-modal="true"],.psheet';
		const open = [...doc.body.querySelectorAll(dialogs)].filter((el) => el.checkVisibility()).at(-1);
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
		return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
	});
}

function headerShare(part: PartRows, sight: DesignSight, icons: PartIcon[], box: DesignBox) {
	const inBox = (entry: DesignSeen) => boxInside(boxOf(entry.edges), box);
	const rows = phoneRows({
		...sight,
		texts: sight.texts.filter(inBox),
		controls: sight.controls.filter(inBox)
	});
	const kept = new Set(part.rows.filter((row) => phoneShows(rows, row)).map((row) => row.id));
	const absent = [...new Set(part.rows.map((row) => row.id))].filter((id) => !kept.has(id));
	const own = icons.filter((icon) => boxInside(icon.box, box));
	return { rows, absent, ...(own.length ? { icons: own } : {}) };
}

/** Pure: one page's phone facts; a desktop element is absent when the phone rows do not hold its words. */
export function phoneFacts(
	part: PartRows,
	phone: Exclude<PhoneDesign, { reason: string }>,
	mark = marks.phone
) {
	const rows = phoneRows(phone.sight, mark);
	const kept = new Set(part.rows.filter((row) => phoneShows(rows, row)).map((row) => row.id));
	const absent = [...new Set(part.rows.map((row) => row.id))].filter((id) => !kept.has(id));
	const icons = phoneIcons(phone.sight, mark);
	const drawn = icons.length ? { icons } : {};
	const painted = phone.ground ? { ground: phone.ground } : {};
	const { width, height } = phone;
	const facts: PhoneFacts = { width, height, rows, absent, ...drawn, ...painted };
	return facts;
}

/**
 * Pure: the build's rows with the facts of a narrow size for each page, each section's share,
 * and any shared page-header layout drawn on that artboard, or with why there are none.
 */
export function withNarrow<Rows extends BuildRows>(
	rows: Rows,
	{ pages, sections: parts }: PageSections,
	design: PhoneDesign,
	size: NarrowSize = 'phone'
): Rows {
	if ('reason' in design) return { ...rows, ...keyed(size, design.reason) };
	const { width, height } = design;
	const drawn = phoneRows(design.sight, marks[size]);
	const icons = phoneIcons(design.sight, marks[size]);
	const layouts = parts.filter((part) => part.kind === 'layout');
	const sections = parts.filter((part) => part.kind !== 'layout');
	const owners = phoneOwners(rows.parts, sections, drawn);
	const shares = pageShares(sections, drawn, owners);
	const named = new Set(sections.map((section) => section.name));
	const headerNames = new Set(
		layouts.filter((part) => part.layoutRole === 'page-header').map((part) => part.name)
	);
	const next = rows.parts.map((part) => {
		if (pages.includes(part.part)) {
			const whole = phoneFacts(part, design, marks[size]);
			return { ...part, ...keyed(size, shares.length ? { ...whole, shares } : whole) };
		}
		// A phone layout part whose row gave no size is judged at the phone artboard's.
		if (size === 'phone' && part.phoneOnly && !part.view)
			return { ...part, view: { width, height } };
		if (size === 'phone' && headerNames.has(part.part) && design.headerBox)
			return {
				...part,
				phone: { width, height, ...headerShare(part, design.sight, icons, design.headerBox) }
			};
		if (!named.has(part.part)) return part;
		const share = { width, height, ...sectionShare(part, drawn, owners) };
		return { ...part, ...keyed(size, share) };
	});
	return { ...rows, parts: next };
}

export const withPhone = <Rows extends BuildRows>(
	rows: Rows,
	pages: string[],
	phone: PhoneDesign,
	sections: PlanPart[] = []
) => withNarrow(rows, { pages, sections }, phone);
