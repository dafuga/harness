<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_bu66qj4rsw -->
<script lang="ts" module>
	import {
		computeListProgress,
		countNewAgentItems,
		formatListDueChip
	} from '$reports/lib/projects-sessions/hub-home/hubLists';
	import type {
		HubList,
		HubListProgress
	} from '$reports/lib/projects-sessions/hub-home/hubLists.types';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';

	/** The accessible name of the one control on the card: it opens the list. */
	export const listCardLabel = (name: string): string => `Open ${name}`;

	/** The blue dot shows only when an agent added items the owner has not seen yet. */
	export const showsNewDot = (list: HubList): boolean => countNewAgentItems(list) > 0;

	/** The bar's fill width, from the list's done percentage. */
	export const barWidth = (progress: HubListProgress): string => `width: ${progress.percent}%`;
</script>

<script lang="ts">
	import '../../../lib/styles/hub-home/personal-lists-card.css';
	import HubAreaTag from './HubAreaTag.svelte';

	/** One list on the Lists page. The whole card is the single control: no inner buttons or fields. */
	let {
		list,
		scope,
		nowMs,
		onOpen
	}: {
		list: HubList;
		scope: HubScope;
		nowMs: number;
		onOpen: (listId: string) => void;
	} = $props();

	const progress = $derived(computeListProgress(list));
	const due = $derived(formatListDueChip(list, nowMs));
</script>

<hx-button
	type="button"
	class="hl-card"
	data-list-id={list.id}
	aria-label={listCardLabel(list.name)}
	onclick={() => onOpen(list.id)}
>
	<hx-span class="hl-card-top">
		<hx-span class="hl-card-name">{list.name}</hx-span>
		{#if showsNewDot(list)}
			<hx-span class="hl-new-dot" aria-label="New items"></hx-span>
		{/if}
		<hx-svg class="hl-chev" viewBox="0 0 24 24" aria-hidden="true">
			<hx-svg-path d="M9 6l6 6-6 6" />
		</hx-svg>
	</hx-span>
	<hx-span class="hl-card-meta">
		<HubAreaTag area={list.area} {scope} />
		{#if list.showOnHome}
			<hx-span class="hl-chip" data-tone="home">On Home</hx-span>
		{/if}
		{#if due}
			<hx-span class="hl-chip" data-tone={due.tone}>{due.label}</hx-span>
		{/if}
	</hx-span>
	<hx-span class="hl-progress">
		<hx-span class="hl-bar" aria-hidden="true">
			<hx-span class="hl-bar-fill" style={barWidth(progress)}></hx-span>
		</hx-span>
		<hx-span class="hl-count">{progress.label}</hx-span>
	</hx-span>
	<hx-span class="hl-last">{list.lastChangeText}</hx-span>
</hx-button>
