// @harness-uid u_kw7hf3onif
import type { LayoutGeometry } from './buildLayout.types';
import type { DeriveSlot } from './buildLayoutSlot.types';
import type { PlanPart } from './buildTask.types';
import type { DesignBox } from './designElement.types';

/** The role of the one layout part no build makes: a top bar, dropped by decision on 3 Dec 2026. */
export const droppedRole = 'top-bar';

/** Pure: the plan draws the part on another artboard than the desktop one, as a phone tab bar. */
export const onBoard = (part: Pick<PlanPart, 'artboardIndex'>) => (part.artboardIndex ?? 0) > 0;

/** The slot each role leaves open; a page header has none. */
const slotNames: Record<string, string> = {
	sidebar: 'page-content',
	'app-shell': 'page-content',
	'phone-tab-bar': 'page-content',
	'dialog-frame': 'dialog-body'
};

const right = (box: DesignBox) => box.x + box.width;
const bottom = (box: DesignBox) => box.y + box.height;

/** Pure: one box lies inside another, give or take the pixels a border or rounding moves it. */
export const boxInside = (inner: DesignBox, outer: DesignBox, slack = 2) =>
	inner.x >= outer.x - slack &&
	inner.y >= outer.y - slack &&
	right(inner) <= right(outer) + slack &&
	bottom(inner) <= bottom(outer) + slack;

/** Pure: the box around several boxes; none for none. */
export function boxAround(boxes: DesignBox[]): DesignBox | undefined {
	if (!boxes.length) return undefined;
	const [x, y] = [Math.min(...boxes.map((box) => box.x)), Math.min(...boxes.map((box) => box.y))];
	const [far, low] = [Math.max(...boxes.map(right)), Math.max(...boxes.map(bottom))];
	return { x, y, width: far - x, height: low - y };
}

/** What a sidebar leaves of the shell around it: the wider of the areas beside it. */
function beside(shell: DesignBox, side: DesignBox): DesignBox {
	const rows = { y: shell.y, height: shell.height };
	const after = { x: right(side), width: right(shell) - right(side), ...rows };
	const before = { x: shell.x, width: side.x - shell.x, ...rows };
	return after.width >= before.width ? after : before;
}

const derive: Record<string, DeriveSlot> = {
	sidebar: (own, _, __, { elements, viewport }) => {
		const around = elements.find((element) => element.id === own.parent)?.rect;
		const shell = around ?? (viewport && { x: 0, y: 0, ...viewport });
		return shell && beside(shell, own.rect);
	},
	'app-shell': (own, _, rects) => {
		const [side] = rects('sidebar');
		return side && beside(own.rect, side);
	},
	'dialog-frame': (own, _, rects, { elements }) => {
		const inside = elements.filter((element) => element.parent === own.id);
		const inner = boxAround(inside.map((element) => element.rect)) ?? own.rect;
		const header = rects('page-header').find((box) => boxInside(box, own.rect));
		const top = header ? bottom(header) : inner.y;
		return { x: inner.x, y: top, width: inner.width, height: bottom(inner) - top };
	},
	'phone-tab-bar': (own, { viewport }) =>
		viewport && { x: 0, y: 0, width: viewport.width, height: own.rect.y }
};

/**
 * Pure: the slot a plan without one leaves a layout part, from its design tree. A sidebar: the
 * shell around it (its parent element, else the artboard) less its own box. An app shell: itself
 * less the plan's sidebar. A dialog frame: its inner box, below the page header when that sits
 * in the frame. A phone tab bar: the artboard above it, at the size its row gives.
 */
function derivedSlot(row: PlanPart, rows: PlanPart[], geometry: LayoutGeometry) {
	const at = (id?: string) => geometry.elements.find((element) => element.id === id);
	const own = at(row.elementId);
	const rects = (role: string) =>
		rows.flatMap((other) => (other.layoutRole === role ? (at(other.elementId)?.rect ?? []) : []));
	return own && derive[row.layoutRole ?? '']?.(own, row, rects, geometry);
}

/** Pure: a layout row with its slot: the plan's own, or the one its design tree gives its role. */
function slotted(row: PlanPart, rows: PlanPart[], geometry?: LayoutGeometry): PlanPart {
	if (row.slot !== undefined) return { ...row, slot: row.slot ?? undefined, slotFrom: 'plan' };
	const name = slotNames[row.layoutRole ?? ''];
	const box = geometry && derivedSlot(row, rows, geometry);
	if (!box || box.width <= 0 || box.height <= 0) return row;
	return { ...row, slot: { name, ...box }, slotFrom: 'derived' };
}

/**
 * Pure: the plan's layout rows, each with its slot. A page header that sits in a dialog frame
 * outside the frame's slot is the frame's own to compose: no page could put it there.
 */
export function withSlots(layout: PlanPart[], geometry?: LayoutGeometry): PlanPart[] {
	const rows = layout.map((row) => slotted(row, layout, geometry));
	const rect = (row: PlanPart) =>
		geometry?.elements.find((element) => element.id === row.elementId)?.rect;
	const frames = rows.filter((row) => row.layoutRole === 'dialog-frame' && row.slot);
	return rows.map((row) => {
		const box = row.layoutRole === 'page-header' && !row.backdrop ? rect(row) : undefined;
		const frame = frames.find((held) => {
			const around = rect(held);
			return (
				box && around && !held.backdrop && boxInside(box, around) && !boxInside(box, held.slot!)
			);
		});
		return frame ? { ...row, usedBy: [frame.name] } : row;
	});
}
