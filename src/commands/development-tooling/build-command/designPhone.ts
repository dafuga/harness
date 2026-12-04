// @harness-uid u_kw7hf3onif
import type {
	BuildRows,
	ContractRow,
	DesignBox,
	PartRows,
	PhoneFacts
} from './buildPartRows.types';
import type { PlanPart } from './buildTask.types';
import type { PhoneDesign } from './designPhone.types';
import { pageShares, phoneOwners, sectionShare } from './designPhoneShares';
import { inspectPlanBoard } from './designPlanArtboard';
import { readPageDesign } from './pageDesignManifest';
import type { DesignSeen, DesignSight } from './part-tester/designSight.types';
import { partSightGlobal, partSightScript } from './part-tester/partSightScript';

const declared = /<meta[^>]+name=["']artboard-size["'][^>]+content=["'](\d{2,4})x(\d{2,4})["']/i;
const widest = 480;
const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const fold = (text: string) => tidy(text).toLowerCase();
const boxOf = ([left, top, right, bottom]: number[]): DesignBox => ({
	...{ x: left, y: top },
	...{ width: right - left, height: bottom - top }
});

/** Pure: the size an artboard declares, when it is a phone's: at most 480 wide. */
export function phoneSize(html: string): { width: number; height: number } | undefined {
	const [, width, height] = declared.exec(html) ?? [];
	return Number(width) <= widest ? { width: Number(width), height: Number(height) } : undefined;
}

/**
 * The approved phone artboard, read by script: no model is called. It is the first artboard
 * after the desktop one that declares a phone's size. Whatever stops the reading is a reason,
 * never an error: a phone that was not read is looked at and not judged.
 */
export async function readPhoneDesign(root: string, name: string): Promise<PhoneDesign> {
	try {
		const design = await readPageDesign(root, name);
		for (const board of design.artboards.slice(1)) {
			const html = await design.tree.read(board.path);
			const view = phoneSize(html);
			if (!view) continue;
			const script = await partSightScript();
			const sight = await inspectPlanBoard(root, html, async (page) => {
				await page.setViewportSize(view);
				await page.evaluate(script);
				return page.evaluate(
					(global) =>
						(globalThis as unknown as Record<string, { designSight(): DesignSight }>)[
							global
						].designSight(),
					partSightGlobal
				);
			});
			return { ...view, sight };
		}
		return { reason: 'the approved design has no phone artboard' };
	} catch (error) {
		const said = error instanceof Error ? error.message : String(error);
		return { reason: said.split('\n')[0].trim().slice(0, 240) };
	}
}

/**
 * Pure: the rows of a phone artboard. Each text and each control is one row, the first time it
 * is shown: a repeated value could stand in for another. A control takes the id of the text
 * drawn inside it, so one element is never judged as two.
 */
export function phoneRows(sight: DesignSight): ContractRow[] {
	const rows: ContractRow[] = [];
	const held = new Map<string, ContractRow>();
	const add = ({ role, text, edges }: DesignSeen, id: string) => {
		const key = `${role ?? ''}|${fold(text)}`;
		const first = held.get(key);
		// A badge drawn twice is one row shown twice: the build shows it as often.
		if (first && !role) first.times = (first.times ?? 1) + 1;
		if (first) return;
		const kind = role ? { kind: 'control' as const, role } : { kind: 'text' as const };
		rows.push({ id, ...kind, value: tidy(text), box: boxOf(edges) });
		held.set(key, rows.at(-1)!);
	};
	sight.texts.forEach((seen, index) => add(seen, `p${index + 1}`));
	const inside = (text: DesignBox, { edges: [left, top, right, bottom] }: DesignSeen) =>
		text.x >= left - 2 &&
		text.y >= top - 2 &&
		text.x + text.width <= right + 2 &&
		text.y + text.height <= bottom + 2;
	sight.controls.forEach((seen, index) => {
		const drawn = rows.find(
			(row) => row.kind === 'text' && fold(row.value) === fold(seen.text) && inside(row.box, seen)
		);
		add(seen, drawn?.id ?? `p${sight.texts.length + index + 1}`);
	});
	return rows;
}

/** Pure: one page's phone facts; a desktop element is absent when no phone row holds its words. */
export function phoneFacts(part: PartRows, phone: Exclude<PhoneDesign, { reason: string }>) {
	const rows = phoneRows(phone.sight);
	const shown = rows.map((row) => fold(row.value)).join('\n');
	const kept = new Set(
		part.rows.filter((row) => shown.includes(fold(row.value))).map((row) => row.id)
	);
	const absent = [...new Set(part.rows.map((row) => row.id))].filter((id) => !kept.has(id));
	const icons = (phone.sight.icons ?? []).flatMap(({ edges, points, mark, by }, index) =>
		points ? [{ id: `pi${index + 1}`, box: boxOf(edges), points, mark, by }] : []
	);
	const drawn = icons.length ? { icons } : {};
	const facts: PhoneFacts = { width: phone.width, height: phone.height, rows, absent, ...drawn };
	return facts;
}

/** Whether a phone sight element lies inside any phone-only layout box (such as PhoneTabBar). */
function inLayoutBoxes({ edges: [left, top, right, bottom] }: DesignSeen, boxes: DesignBox[]) {
	return boxes.some(
		(box) =>
			left >= box.x - 2 &&
			top >= box.y - 2 &&
			right <= box.x + box.width + 2 &&
			bottom <= box.y + box.height + 2
	);
}

/** A phone artboard without rows drawn inside phone-only layout parts, for section ownership. */
function withoutPhoneLayouts(sight: DesignSight, parts: PartRows[]): DesignSight {
	const boxes = parts.flatMap((part) =>
		(part.phoneOnly || (part.view && part.view.width <= widest)) && part.box ? [part.box] : []
	);
	if (!boxes.length) return sight;
	return {
		...sight,
		texts: sight.texts.filter((seen) => !inLayoutBoxes(seen, boxes)),
		controls: sight.controls.filter((seen) => !inLayoutBoxes(seen, boxes))
	};
}

/**
 * Pure: the build's rows with the phone facts of each page and the share of each section, or
 * with why there are none. A section is judged on the rows it owns outside phone-only layouts
 * before the page is built; the page keeps the whole artboard, where alone the order across
 * sections and phone layouts can be seen.
 */
export function withPhone<Rows extends BuildRows>(
	rows: Rows,
	pages: string[],
	phone: PhoneDesign,
	sections: PlanPart[] = []
): Rows {
	if ('reason' in phone) return { ...rows, phone: phone.reason };
	const { width, height } = phone;
	const drawn = phoneRows(withoutPhoneLayouts(phone.sight, rows.parts));
	const owners = phoneOwners(rows.parts, sections, drawn);
	const shares = pageShares(sections, drawn, owners);
	const named = new Set(sections.map((section) => section.name));
	const parts = rows.parts.map((part) => {
		if (pages.includes(part.part)) {
			const whole = phoneFacts(part, phone);
			return { ...part, phone: shares.length ? { ...whole, shares } : whole };
		}
		// A phone layout part whose row gave no size is judged at the phone artboard's.
		if (part.phoneOnly && !part.view) return { ...part, view: { width, height } };
		if (!named.has(part.part)) return part;
		return { ...part, phone: { width, height, ...sectionShare(part, drawn, owners) } };
	});
	return { ...rows, parts };
}
