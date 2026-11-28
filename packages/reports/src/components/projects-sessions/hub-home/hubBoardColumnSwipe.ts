// @harness-uid u_hbcsw4ipe2
import { fromAction, type Attachment } from 'svelte/attachments';
import { MediaQuery } from 'svelte/reactivity';
import type { HomeBoardColumn } from '$reports/lib/projects-sessions/hub-home/homeBoard.types';
import { swipeColumn } from './hubBoardSwipe';
import { boardColumns } from './hubHomeBoardView';
import { swipeColumns } from './swipeColumns';

const ids = boardColumns.map((column) => column.id);

/** On a phone, where one column shows at a time, a sideways swipe moves to the next one. */
export function boardColumnSwipe(
	current: () => HomeBoardColumn,
	select: (column: HomeBoardColumn) => void
): Attachment<HTMLElement> {
	const phone = new MediaQuery('max-width: 700px');
	return fromAction(swipeColumns, () => ({
		enabled: phone.current,
		onswipe: (gesture) => {
			const next = swipeColumn(ids, current(), gesture);
			if (next) select(next);
		}
	}));
}
