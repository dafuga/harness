// @harness-uid u_kw7hf3onif
import type { ContractRow, PartRows, PartSlot } from '../buildPartRows.types';
import { orderFailures } from './partOrder';
import type { LookAt, PartProps, PartRenderer, RowFailure, Viewport } from './partTester.types';
import type { PageSight } from './partVisibility.types';

const rowId = (slot: PartSlot) => `slot:${slot.prop}`;

/** The text the tester passes into a slot: one no design holds. */
export const slotMarker = (slot: PartSlot) => `${slot.prop} slot marker`;

/** Each slot as a row: its marker, at the place the design draws the part that goes there. */
const slotRows = (slots: PartSlot[]): ContractRow[] =>
	slots.map((slot) => ({ id: rowId(slot), kind: 'text', value: slotMarker(slot), box: slot.box }));

/** Pure: a frame shows only what it is passed: any other visible text is its own. */
function frameFailures(slots: PartSlot[], sight: PageSight, viewport: string): RowFailure[] {
	const markers = new Set(slots.map(slotMarker));
	const own = sight.texts.filter((text) => /[\p{L}\p{N}]/u.test(text) && !markers.has(text));
	return slots
		.filter((slot) => slot.frame && own.length)
		.map((slot) => ({
			...{ row: rowId(slot), check: 'slot' as const, viewport },
			expected: 'a frame shows only what it is passed',
			seen: `its own text ${own.map((text) => `"${text}"`).join(', ')}`
		}));
}

/**
 * Pure: a marker no person can see, one that left its design place among the part's rows, or a
 * frame with text of its own.
 */
export function slotFailures(wanted: PartRows, sight: PageSight, viewport: string): RowFailure[] {
	const slots = wanted.slots ?? [];
	const unseen = slots.flatMap((slot, index) => {
		const seen = sight.rows[wanted.rows.length + index];
		const expected = `the part passed as \`${slot.prop}\` (${slot.part}) is visible to a person`;
		return seen.ok
			? []
			: [{ row: rowId(slot), check: 'slot' as const, viewport, expected, seen: seen.seen }];
	});
	const moved = orderFailures([...wanted.rows, ...slotRows(slots)], sight.rows, viewport)
		.filter((failure) => failure.row.includes('slot:'))
		.map((failure) => ({ ...failure, check: 'slot' as const }));
	return [...unseen, ...moved, ...frameFailures(slots, sight, viewport)];
}

/**
 * A part that leaves a place open for another part is rendered once more with a marker passed
 * into each slot and looked at for its rows and the markers: each marker must be visible, and
 * sit among the part's rows where the design draws the part that goes there. A frame is passed
 * its marker as `children` and may show nothing else.
 */
export async function slotLook(
	wanted: PartRows,
	example: PartProps,
	view: Viewport,
	tools: { look: (rows: PartRows) => LookAt; snippet: PartRenderer['snippet'] }
): Promise<RowFailure[]> {
	const slots = wanted.slots ?? [];
	if (!slots.length) return [];
	const passed = slots.map((slot) => [slot.prop, tools.snippet(`<p>${slotMarker(slot)}</p>`)]);
	const rows = [...wanted.rows, ...slotRows(slots)];
	const props = { ...example, ...Object.fromEntries(passed) };
	const sight = await tools.look({ ...wanted, rows })(props, view, 'slot', []);
	return slotFailures(wanted, sight, `${view.width}x${view.height}`);
}
