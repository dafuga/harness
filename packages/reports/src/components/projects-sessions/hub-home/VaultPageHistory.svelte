<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import EmptyMessage from './EmptyMessage.svelte';
	import ListGroup from './ListGroup.svelte';
	import { groupHistoryByDay } from './VaultPage';
	import type { VaultProjectedRow } from './VaultPage.types';

	let { rows = [] }: { rows?: readonly VaultProjectedRow[] } = $props();

	const groups = $derived(groupHistoryByDay(rows));

	function dotClass(status: VaultProjectedRow['status']): string {
		if (status === 'Approved') return 'dot ok';
		if (status === 'Refused') return 'dot vp-dot-err';
		return 'dot vp-dot-muted';
	}

	function pillClass(status: VaultProjectedRow['status']): string {
		if (status === 'Approved') return 'vp-pill vp-pill-ok';
		if (status === 'Refused') return 'vp-pill vp-pill-err';
		return 'vp-pill vp-pill-muted';
	}
</script>

{#if groups.length === 0}
	<EmptyMessage
		kind="empty"
		title="No history yet"
		text="Completed Vault requests will appear here."
	/>
{:else}
	<hx-div class="vp-history-stack">
		{#each groups as group (group.day)}
			<ListGroup title={group.day}>
				{#each group.rows as row (row.key)}
					<hx-div class="vp-decision-row">
						<hx-span class={dotClass(row.status)} aria-hidden="true"></hx-span>
						<hx-span class="t">
							<hx-strong>{row.title}</hx-strong>
							<hx-span class="sub"
								>{[row.site, row.task !== row.title ? row.task : '', row.agent, row.time]
									.filter(Boolean)
									.join(' · ')}</hx-span
							>
						</hx-span>
						<hx-span class={pillClass(row.status)}>{row.outcome || row.status}</hx-span>
					</hx-div>
				{/each}
			</ListGroup>
		{/each}
	</hx-div>
{/if}
