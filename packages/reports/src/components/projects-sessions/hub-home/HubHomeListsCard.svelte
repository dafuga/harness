<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_25dwd7mbnx -->
<script lang="ts">
	import '../../../lib/styles/hub-home/personal-lists-home.css';
	import {
		computeListProgress,
		formatListDueChip,
		selectHomeLists
	} from '$reports/lib/projects-sessions/hub-home/hubLists';
	import type { HubList } from '$reports/lib/projects-sessions/hub-home/hubLists.types';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import HubAreaTag from './HubAreaTag.svelte';

	/** Tracked lists for Home. Completed lists stay with "All done" until the end of the Lisbon day. */
	let {
		lists,
		scope,
		nowMs,
		onOpenList,
		onOpenAllLists
	}: {
		lists: readonly HubList[];
		scope: HubScope;
		nowMs: number;
		onOpenList: (listId: string) => void;
		onOpenAllLists: () => void;
	} = $props();

	const titleId = $props.id();
	const visible = $derived(selectHomeLists(lists, scope, nowMs));
	const rows = $derived(
		visible.map((list) => ({
			list,
			progress: computeListProgress(list),
			due: dueLine(list, nowMs)
		}))
	);

	/** The due sub-line. "All done" needs none, because the progress label already says it. */
	function dueLine(list: HubList, now: number): { text: string; tone: string } | null {
		const chip = formatListDueChip(list, now);
		if (!chip || chip.tone === 'ok') return null;
		if (chip.tone === 'now') return { text: chip.label, tone: 'now' };
		if (chip.tone === 'today') return { text: `Due ${chip.label.toLowerCase()}`, tone: 'today' };
		return { text: `Due ${chip.label}`, tone: 'neutral' };
	}
</script>

<hx-section class="hl-home-card" aria-labelledby={titleId}>
	<hx-div class="hl-home-head">
		<hx-h2 id={titleId} class="hl-home-title">Lists</hx-h2>
		<hx-span class="hl-home-count">{visible.length}</hx-span>
		<hx-button type="button" class="hl-home-open" onclick={onOpenAllLists}>Open Lists</hx-button>
	</hx-div>
	{#if rows.length === 0}
		<hx-p class="hl-home-empty">No lists on Home</hx-p>
	{:else}
		<hx-ul class="hl-home-rows">
			{#each rows as row (row.list.id)}
				<hx-li class="hl-home-row">
					<hx-button
						type="button"
						class="hl-home-row-button"
						onclick={() => onOpenList(row.list.id)}
					>
						<hx-span class="hl-home-row-text">
							<hx-span class="hl-home-row-name">{row.list.name}</hx-span>
							<hx-span class="hl-home-row-meta">
								<HubAreaTag area={row.list.area} {scope} />
								{#if row.due}
									<hx-span class="hl-home-due" data-tone={row.due.tone}>{row.due.text}</hx-span>
								{/if}
							</hx-span>
						</hx-span>
						<hx-span class="hl-home-progress" role="img" aria-label={row.progress.label}>
							<hx-span class="hl-home-track">
								<hx-span class="hl-home-fill" style:width={`${row.progress.percent}%`}></hx-span>
							</hx-span>
							<hx-span class="hl-home-progress-text">{row.progress.shortLabel}</hx-span>
						</hx-span>
					</hx-button>
				</hx-li>
			{/each}
		</hx-ul>
	{/if}
</hx-section>
