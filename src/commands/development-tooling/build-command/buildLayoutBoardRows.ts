// @harness-uid u_kw7hf3onif
import type { LayoutBoard, LayoutBoards } from './buildLayoutBoard.types';
import { onBoard } from './buildLayoutSlot';
import { buildPartRows } from './buildPartRows';
import type { BuildRows, DesignBox, PartRows } from './buildPartRows.types';
import type { PartUsesInput } from './buildPartUses.types';
import type { PlanPart } from './buildTask.types';
import type { ElementLooks } from './designLook.types';

const at = (box: DesignBox) => `${box.x},${box.y} ${box.width}x${box.height}`;
const same = (one: DesignBox, other: DesignBox) =>
	(['x', 'y', 'width', 'height'] as const).every((side) => Math.abs(one[side] - other[side]) <= 1);

/** One part's rows and look, read from the tree and looks of the artboard it is drawn on. */
function boardPart(part: PartRows, planned: PlanPart, board: LayoutBoard | undefined, look: Look) {
	const id = planned.elementId ?? part.part;
	const unread = (why: string): PartRows => ({ ...part, unread: { ids: [id], crop: true, why } });
	if (!board) return unread('its artboard was not read: the build read no other artboard');
	if ('reason' in board) return unread(`its artboard was not read: ${board.reason}`);
	const now = board.elements.find((element) => element.id === id)?.rect;
	if (!planned.rect || !now || !same(now, planned.rect)) {
		const drawn = now ? `at ${at(now)}` : 'nowhere';
		const planBox = planned.rect ? at(planned.rect) : 'no box';
		return unread(
			`${id} is at ${planBox} in the plan and ${drawn} in ${board.file} as it renders now`
		);
	}
	// Alone with its own tree, the part is read as any part of the desktop artboard is.
	const alone = { ...planned, artboardIndex: 0, usedBy: [] };
	const visual = [{ name: planned.name, elementIds: [id] }];
	const input = { main: [], shared: [alone], data: [], visual, elements: board.elements };
	const [read] = look(buildPartRows(input), input, board.looks).parts;
	return { ...read, board: { html: board.file, viewport: board.viewport } };
}

type Look = (rows: BuildRows, input: PartUsesInput, looks: ElementLooks) => BuildRows;

/**
 * Pure: the rows with each layout part of another artboard read from that artboard: its rows,
 * box and look come from its own tree at its own size, never from the desktop tree, whose
 * element ids mean other elements. A part whose artboard was not read, or draws its element
 * elsewhere, is left unread: it can never pass, and the build stops before it is worked.
 */
export function withBoards<Rows extends BuildRows>(
	rows: Rows,
	input: PartUsesInput & LayoutBoards,
	look: Look
): Rows {
	const plan = [...input.main, ...input.shared].filter(onBoard);
	if (!plan.length) return rows;
	const parts = rows.parts.map((part) => {
		const planned = plan.find((row) => row.name === part.part);
		const board = input.boards?.find((read) => read.index === planned?.artboardIndex);
		return planned ? boardPart(part, planned, board, look) : part;
	});
	return { ...rows, parts };
}
