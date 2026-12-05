<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_4m333yp3x2 -->
<script module lang="ts">
	export const example = {
		rows: [
			{
				title: 'Sign in to github.com',
				detail: 'Atlas-Mac, tracker item TRK-2041, needs a verification code',
				time: '42s'
			},
			{
				title: 'Open AWS console',
				detail: 'dcnuc3, approval only',
				time: '180s'
			},
			{
				title: 'Import 14 passwords from Chrome',
				detail: 'Waiting for confirmation',
				time: '95s'
			}
		]
	};
</script>

<script lang="ts">
	import PendingRequestRow from './PendingRequestRow.svelte';

	let {
		rows
	}: {
		rows: { title: string; detail: string; time: string }[];
	} = $props();
</script>

<hx-ul class="pending-request-list" data-harness-component="pending-request-list">
	{#each rows as row, index (index)}
		<hx-li class="pending-request-item">
			<PendingRequestRow title={row.title} detail={row.detail} time={row.time} />
		</hx-li>
	{/each}
</hx-ul>

<style>
	ul.pending-request-list {
		display: block;
		box-sizing: border-box;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li.pending-request-item {
		display: block;
		margin: 0;
		padding: 0;
	}

	li.pending-request-item :global(button.pending-request-row) {
		padding: 12px 16px;
		padding-left: 16px;
		padding-right: 16px;
		border-bottom: 0;
	}
</style>
