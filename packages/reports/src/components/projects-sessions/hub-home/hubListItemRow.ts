// @harness-uid u_hlrowtypes
import type {
	HubListActorRef,
	HubListItem
} from '$reports/lib/projects-sessions/hub-home/hubLists.types';

/** Pixels a touch swipe must travel left before the Delete button is revealed. */
export const SWIPE_REVEAL_PX = 56;

/** Clock time for attribution lines is always shown in Lisbon. */
const CLOCK_ZONE = 'Europe/Lisbon';

/** Icon paths for the 24x24 row glyphs (grip, tick, trash). */
export const ROW_ICON_PATHS = {
	grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
	tick: 'M5 12.5l4.5 4.5L19 7.5',
	trash: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12'
} as const;

export type RowKeyAction = 'up' | 'down' | 'delete' | 'edit';

/** @pure The "HH:MM" clock reading of an ISO time in Lisbon, or '' when missing or invalid. */
export function formatClock(iso: string | null | undefined): string {
	if (!iso) return '';
	const time = Date.parse(iso);
	if (Number.isNaN(time)) return '';
	return new Intl.DateTimeFormat('en-GB', {
		timeZone: CLOCK_ZONE,
		hour: '2-digit',
		minute: '2-digit',
		hour12: false
	}).format(new Date(time));
}

/** @pure Only agents and members are attributed; the owner's own changes read plainly. */
function isAttributed(actor: HubListActorRef | null | undefined): actor is HubListActorRef {
	return !!actor && actor.kind !== 'owner' && actor.name.trim().length > 0;
}

function joinAttribution(head: string, clock: string): string {
	return clock ? `${head} · ${clock}` : head;
}

/** @pure "Atlas ticked · 16:20" for a done agent item, "Family added · 18:36" otherwise, or null. */
export function attributionLabel(item: HubListItem): string | null {
	if (item.done && isAttributed(item.doneBy)) {
		return joinAttribution(`${item.doneBy.name} ticked`, formatClock(item.doneAt));
	}
	if (isAttributed(item.createdBy)) {
		return joinAttribution(`${item.createdBy.name} added`, formatClock(item.createdAt));
	}
	return null;
}

/** @pure Maps a keydown on the focused row (not its children) to an action, or null. */
export function rowKeyAction(key: string, altKey: boolean): RowKeyAction | null {
	if (altKey && key === 'ArrowUp') return 'up';
	if (altKey && key === 'ArrowDown') return 'down';
	if (altKey) return null;
	if (key === 'Delete') return 'delete';
	if (key === 'Enter') return 'edit';
	return null;
}

/** @pure A leftward touch swipe that travelled far enough reveals the Delete button. */
export function swipeReveals(deltaX: number): boolean {
	return deltaX <= -SWIPE_REVEAL_PX;
}

/** @pure The text a finished edit saves, or null when it is blank or unchanged. */
export function editedText(draft: string, original: string): string | null {
	const text = draft.trim();
	return text && text !== original ? text : null;
}

/** @pure Swipe state once a touch lifts: a long leftward swipe opens, a rightward one closes. */
export function nextSwipeOpen(open: boolean, deltaX: number): boolean {
	if (swipeReveals(deltaX)) return true;
	return deltaX > 0 ? false : open;
}
