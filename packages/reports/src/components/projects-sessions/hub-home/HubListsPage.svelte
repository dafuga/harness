<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_b2angbod3a -->
<script lang="ts" module>
	import { inScope } from '$reports/lib/projects-sessions/hub-home/hubCalendarModel';
	import {
		sortListsForDisplay,
		summarizeListsForScope
	} from '$reports/lib/projects-sessions/hub-home/hubLists';
	import type {
		HubList,
		HubListArea,
		HubListsSummary
	} from '$reports/lib/projects-sessions/hub-home/hubLists.types';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';

	/** Global: no lists at all. Tab: lists exist, but none in the chosen Work/Personal tab. */
	export type ListsEmptyKind = 'none' | 'global' | 'tab';

	export const AREA_WORD: Record<HubListArea, string> = { work: 'Work', personal: 'Personal' };

	/** The area the other tab shows, for the scoped empty state's pointer. */
	export const otherArea = (scope: HubScope): HubListArea =>
		scope === 'work' ? 'personal' : 'work';

	/** Which empty state, if any, the page shows for this scope. */
	export function listsEmptyKind(lists: readonly HubList[], scope: HubScope): ListsEmptyKind {
		const active = sortListsForDisplay(lists);
		if (active.length === 0) return 'global';
		return active.some((list) => inScope(list.area, scope)) ? 'none' : 'tab';
	}

	/** Cards for the scope, in Home -> recent -> all-done order, with deleted lists left out. */
	export function visibleListsForScope(lists: readonly HubList[], scope: HubScope): HubList[] {
		return sortListsForDisplay(lists).filter((list) => inScope(list.area, scope));
	}

	/** How many lists sit in the other area, for the sentence that points to them. */
	export function otherAreaCount(lists: readonly HubList[], scope: HubScope): number {
		const area = otherArea(scope);
		return sortListsForDisplay(lists).filter((list) => list.area === area).length;
	}

	/** The sentence in a scoped empty state, e.g. "Your 5 personal lists are under Personal or Both." */
	export function otherAreaSentence(count: number, scope: HubScope): string {
		const area = otherArea(scope);
		const noun = count === 1 ? 'list is' : 'lists are';
		return `Your ${count} ${AREA_WORD[area].toLowerCase()} ${noun} under ${AREA_WORD[area]} or Both.`;
	}

	/** The line above the cards. It counts only what the current Work/Personal/Both switch shows. */
	export const summaryLine = (lists: readonly HubList[], scope: HubScope): HubListsSummary =>
		summarizeListsForScope(lists, scope);
</script>

<script lang="ts">
	import '$reports/lib/styles/hub-home/personal-lists-page.css';
	import HubListCard from './HubListCard.svelte';

	/** The Lists index: summary, New list, banners, the scoped grid and the empty states. */
	let {
		lists,
		scope,
		nowMs,
		offline = false,
		deletedListBanner = null,
		onOpenList,
		onNewList,
		onSwitchScope
	}: {
		lists: readonly HubList[];
		scope: HubScope;
		nowMs: number;
		offline?: boolean;
		deletedListBanner?: { listName: string; onUndo: () => void } | null;
		onOpenList: (listId: string) => void;
		onNewList: () => void;
		onSwitchScope?: (scope: HubScope) => void;
	} = $props();

	const emptyKind = $derived(listsEmptyKind(lists, scope));
	const cards = $derived(visibleListsForScope(lists, scope));
	const summary = $derived(summaryLine(lists, scope));
	const tabWord = $derived(scope === 'both' ? '' : AREA_WORD[scope].toLowerCase());
	const others = $derived(otherAreaCount(lists, scope));
</script>

<hx-div class="hl-page" data-harness-component="lists-page" data-scope={scope}>
	{#if offline}
		<hx-p class="hl-banner" role="status" data-tone="warning">
			Offline: lists are read-only until you reconnect.
		</hx-p>
	{/if}
	{#if deletedListBanner}
		<hx-div class="hl-banner" role="status">
			<hx-span>Deleted "{deletedListBanner.listName}"</hx-span>
			<hx-button class="hl-undo" type="button" onclick={deletedListBanner.onUndo}>Undo</hx-button>
		</hx-div>
	{/if}

	{#if emptyKind === 'global'}
		<hx-div class="hl-empty" data-empty="global">
			<hx-h2 class="hl-empty-title">No lists yet</hx-h2>
			<hx-p class="hl-empty-text">
				Keep anything you want to tick off: groceries, a release checklist, questions for a call.
			</hx-p>
			<hx-div class="hl-empty-actions">
				<hx-button class="hl-new" type="button" disabled={offline} onclick={onNewList}>
					New list
				</hx-button>
			</hx-div>
		</hx-div>
	{:else}
		<hx-div class="hl-head">
			<hx-p class="hl-summary" data-testid="lists-summary">{summary.label}</hx-p>
			<hx-button class="hl-new" type="button" disabled={offline} onclick={onNewList}>
				New list
			</hx-button>
		</hx-div>

		{#if emptyKind === 'tab'}
			<hx-div class="hl-empty" data-empty="tab">
				<hx-h2 class="hl-empty-title">No {tabWord} lists</hx-h2>
				<hx-p class="hl-empty-text">{otherAreaSentence(others, scope)}</hx-p>
				<hx-div class="hl-empty-actions">
					{#if onSwitchScope}
						<hx-button
							class="hl-secondary"
							type="button"
							onclick={() => onSwitchScope?.(otherArea(scope))}
						>
							Show {AREA_WORD[otherArea(scope)]}
						</hx-button>
					{/if}
					<hx-button class="hl-new" type="button" disabled={offline} onclick={onNewList}>
						New {tabWord} list
					</hx-button>
				</hx-div>
			</hx-div>
		{:else}
			<hx-ul class="hl-grid" aria-label="Lists">
				{#each cards as list (list.id)}
					<hx-li>
						<HubListCard {list} {scope} {nowMs} onOpen={onOpenList} />
					</hx-li>
				{/each}
			</hx-ul>
		{/if}
	{/if}
</hx-div>
