// @harness-uid u_hldetailhlp1
import {
	formatDayHeading,
	lisbonParts
} from '$reports/lib/projects-sessions/hub-home/hubCalendarModel';
import {
	computeListProgress,
	parsePastedItemLines
} from '$reports/lib/projects-sessions/hub-home/hubLists';
import type {
	HubList,
	HubListAgentOption,
	HubListArea,
	HubListItem
} from '$reports/lib/projects-sessions/hub-home/hubLists.types';

/** A ticked row waits this long, struck through with Undo, before it moves into Done. */
export const TICK_DELAY_MS = 1000;
/** Undo toasts for a deleted item or cleared Done items stay this long. */
export const UNDO_TOAST_MS = 6000;
/** The Done section shows this many latest ticked items until the owner expands it. */
export const DONE_PREVIEW_COUNT = 2;

/** Everything the detail screen receives. Every mutation names the list it changes. */
export interface HubListDetailPageProps {
	list: HubList;
	agents: readonly HubListAgentOption[];
	nowMs: number;
	autoFocusAdd?: boolean;
	offline?: boolean;
	tickDelayMs?: number;
	onBack: () => void;
	onEditList: () => void;
	onDeleteList: (listId: string) => Promise<void> | void;
	onAddItems: (listId: string, texts: string[]) => Promise<void> | void;
	onToggleItem: (listId: string, itemId: string) => Promise<void> | void;
	onEditItem: (listId: string, itemId: string, text: string) => Promise<void> | void;
	onReorderItem: (listId: string, itemId: string, toIndex: number) => Promise<void> | void;
	onDeleteItem: (listId: string, itemId: string) => Promise<void> | void;
	onRestoreItem: (listId: string, item: HubListItem) => Promise<void> | void;
	onClearDone: (listId: string) => Promise<void> | void;
	onRestoreDone: (listId: string, items: HubListItem[]) => Promise<void> | void;
	onToggleHome: (listId: string, showOnHome: boolean) => Promise<void> | void;
	onOpenDueDialog: (mode?: 'due' | 'tracking') => void;
	onUpdateAgents: (listId: string, agentIds: string[]) => Promise<void> | void;
}

/** @pure To do rows in their saved order. */
export function activeItems(items: readonly HubListItem[]): HubListItem[] {
	return items.filter((item) => !item.done).sort((a, b) => a.order - b.order);
}

function doneTime(item: HubListItem): number {
	const ms = Date.parse(item.doneAt ?? '');
	return Number.isNaN(ms) ? 0 : ms;
}

/** @pure Done rows, most recently ticked first. */
export function doneItems(items: readonly HubListItem[]): HubListItem[] {
	return items.filter((item) => item.done).sort((a, b) => doneTime(b) - doneTime(a));
}

/** @pure The Done rows to show: the latest two until the owner expands the section. */
export function visibleDoneItems(done: readonly HubListItem[], expanded: boolean): HubListItem[] {
	return expanded ? [...done] : done.slice(0, DONE_PREVIEW_COUNT);
}

/** @pure How many Done rows the "Show N more" control reveals. */
export function hiddenDoneCount(done: readonly HubListItem[], expanded: boolean): number {
	return expanded ? 0 : Math.max(0, done.length - DONE_PREVIEW_COUNT);
}

/** @pure Deleting a list with items still left needs one more click. */
export function deleteNeedsConfirm(items: readonly HubListItem[]): boolean {
	return computeListProgress({ items: [...items] }).remaining > 0;
}

/** @pure The index a keyboard move (Alt+Arrow) lands on, or null at the top or bottom. */
export function moveTarget(
	items: readonly HubListItem[],
	itemId: string,
	direction: 'up' | 'down'
): number | null {
	const index = items.findIndex((item) => item.id === itemId);
	const next = direction === 'up' ? index - 1 : index + 1;
	return index < 0 || next < 0 || next >= items.length ? null : next;
}

/** @pure The index a drag lands on, or null when the drop changes nothing. */
export function dropTarget(
	items: readonly HubListItem[],
	fromId: string | null,
	overId: string
): number | null {
	const toIndex = items.findIndex((item) => item.id === overId);
	return fromId && fromId !== overId && toIndex >= 0 ? toIndex : null;
}

/** @pure One item per non-blank line of the add field, in order. */
export function itemsFromAddText(raw: string): string[] {
	return parsePastedItemLines(raw);
}

/** @pure "Sat 5 Dec, 10:00" in Lisbon time, or "None" when there is no time. */
export function formatDueLine(iso: string | null | undefined): string {
	if (!iso) return 'None';
	const ms = Date.parse(iso);
	if (Number.isNaN(ms)) return 'None';
	const parts = lisbonParts(ms);
	return `${formatDayHeading(parts.iso)}, ${parts.time}`;
}

/** @pure The area word in the list's subtitle. */
export function areaLabel(area: HubListArea): string {
	return area === 'work' ? 'Work' : 'Personal';
}

/** @pure Two letters for an agent chip, such as "FA" for Family. */
export function agentInitials(name: string): string {
	return name.trim().slice(0, 2).toUpperCase();
}

/** @pure Agents the list already allows, in the order they were given. */
export function allowedAgents(
	agents: readonly HubListAgentOption[],
	allowedIds: readonly string[]
): HubListAgentOption[] {
	return agents.filter((agent) => allowedIds.includes(agent.id));
}

/** @pure Agents that are not yet allowed on this list. */
export function availableAgents(
	agents: readonly HubListAgentOption[],
	allowedIds: readonly string[]
): HubListAgentOption[] {
	return agents.filter((agent) => !allowedIds.includes(agent.id));
}

/** @pure The allowed agent ids after one agent is added or removed. */
export function nextAgentIds(
	allowedIds: readonly string[],
	agentId: string,
	allow: boolean
): string[] {
	const without = allowedIds.filter((id) => id !== agentId);
	return allow ? [...without, agentId] : without;
}

/** An Undo toast: its text and the action that reverses the change it reports. */
export interface HubListToast {
	message: string;
	undo: () => void;
}

/** Ticked rows wait out the Undo window, then settle once through `settle`. `onChange` gets the waiting ids. */
export function createTickQueue(
	settle: (itemId: string) => void,
	onChange: (pendingIds: string[]) => void
) {
	const timers = new Map<string, ReturnType<typeof setTimeout>>();
	const sync = (): void => onChange([...timers.keys()]);
	function cancel(itemId: string): void {
		clearTimeout(timers.get(itemId));
		timers.delete(itemId);
		sync();
	}
	return {
		has: (itemId: string): boolean => timers.has(itemId),
		schedule(itemId: string, delayMs: number): void {
			if (timers.has(itemId)) return;
			timers.set(
				itemId,
				setTimeout(() => {
					cancel(itemId);
					settle(itemId);
				}, delayMs)
			);
			sync();
		},
		cancel,
		/** Settles every waiting tick now, so a tick is never lost when the page closes. */
		flush(): void {
			for (const [itemId, timer] of timers) {
				clearTimeout(timer);
				settle(itemId);
			}
			timers.clear();
		}
	};
}

/** One Undo toast at a time; it hides itself after `ms` unless replaced or undone. */
export function createToastTimer(onChange: (toast: HubListToast | null) => void, ms: number) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let current: HubListToast | null = null;
	const hide = (): void => {
		clearTimeout(timer);
		current = null;
		onChange(null);
	};
	return {
		show(toast: HubListToast): void {
			clearTimeout(timer);
			current = toast;
			onChange(toast);
			timer = setTimeout(hide, ms);
		},
		/** Runs the current toast's undo and hides it. */
		undo(): void {
			const reverse = current?.undo;
			hide();
			reverse?.();
		},
		clear(): void {
			clearTimeout(timer);
		}
	};
}
