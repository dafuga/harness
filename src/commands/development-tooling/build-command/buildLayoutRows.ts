// @harness-uid u_kw7hf3onif
import type { PartShell } from './buildLayoutRows.types';
import { boxInside } from './buildLayoutSlot';
import type { PartRows } from './buildPartRows.types';
import type { PlanPart } from './buildTask.types';

/** Pure: where a slot is, as briefs and facts say it. */
export const slotPlace = ({ box }: Pick<PartShell, 'box'>) =>
	`${box.width}x${box.height} px at ${box.x},${box.y} on the artboard`;

/**
 * Pure: a part's rows with what shared layout parts change. A layout part with a slot is a
 * shell: what the design draws in the slot is the page's and no row of its own, and it is judged
 * at the size its row gives. A part that composes such a layout is rendered inside it.
 */
export function shellRows(rows: PartRows, part: PlanPart, plan: PlanPart[]): PartRows {
	const inside = plan
		.filter((layout) => layout.kind === 'layout' && layout.slot)
		.filter((layout) => layout.usedBy.includes(part.name))
		.map((layout) => ({ layout: layout.name, slot: layout.slot!.name }));
	const told = inside.length ? { ...rows, inside } : rows;
	if (part.kind !== 'layout') return told;
	const phone = part.layoutRole === 'phone-tab-bar' ? { phoneOnly: true as const } : {};
	const sized = { ...told, ...(part.viewport ? { view: part.viewport } : phone) };
	if (!part.slot) return sized;
	const { name, ...box } = part.slot;
	const shell: PartShell = { name, box, from: part.slotFrom ?? 'plan' };
	return { ...sized, shell, rows: sized.rows.filter((row) => !boxInside(row.box, box)) };
}
