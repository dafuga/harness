// @harness-uid u_hbcsw4ipe2
import { fromAction, type Attachment } from 'svelte/attachments';
import { MediaQuery } from 'svelte/reactivity';
import type { BoardColumnId } from './hubHomeBoardView.types';
import { swipeColumn } from './hubBoardSwipe';
import { boardColumns } from './hubHomeBoardView';
import { swipeColumns } from './swipeColumns';

const ids = boardColumns.map((column) => column.id);

/** On a phone, where one column shows at a time, a sideways swipe moves to the next one. */
export function boardColumnSwipe(
	current: () => BoardColumnId,
	select: (column: BoardColumnId) => void,
	visible?: () => readonly BoardColumnId[] | undefined
): Attachment<HTMLElement> {
	const phone = new MediaQuery('max-width: 700px');
	return fromAction(swipeColumns, () => ({
		enabled: phone.current,
		onswipe: (gesture) => {
			const next = swipeColumn(visible?.() ?? ids, current(), gesture);
			if (next) select(next);
		}
	}));
}
