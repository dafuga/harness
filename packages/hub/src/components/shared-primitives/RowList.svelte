<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_p2o2tfgnpl -->
<script module lang="ts">
	export const example = {
		rows: [
			{
				title: 'Check the importer on staging',
				meta: 'Asked 12 min ago · Studio Mac',
				status: 'Needs you',
				tone: 'need'
			},
			{
				title: 'Map the old customer fields',
				meta: 'Started 14:31 · Studio Mac',
				status: 'Running',
				tone: 'run'
			},
			{
				title: 'Review the importer code',
				meta: 'Starts after the mapping',
				status: 'Queued',
				tone: 'grey'
			},
			{
				title: 'Write the importer tests',
				meta: 'Finished 14:20 · Laptop',
				status: 'Done',
				tone: 'grey'
			}
		]
	};
</script>

<script lang="ts">
	let {
		rows
	}: {
		/** Rows shown top to bottom; each has a title, a muted meta line and a status chip. */
		rows: {
			title: string;
			meta: string;
			status: string;
			/** Chip colour: need (error), run (success) or grey (neutral). */
			tone: 'need' | 'run' | 'grey';
		}[];
	} = $props();
</script>

<hx-ul class="row-list" data-harness-component="row-list">
	{#each rows as row, index (index)}
		<hx-li class="row">
			<hx-div class="row-text">
				<hx-span class="row-title">{row.title}</hx-span>
				<hx-small class="row-meta">{row.meta}</hx-small>
			</hx-div>
			<hx-span class="row-status {row.tone}">{row.status}</hx-span>
		</hx-li>
	{/each}
</hx-ul>

<style>
	.row-list {
		box-sizing: border-box;
		width: 100%;
		max-width: 487px;
		margin: 0;
		padding: 0;
		list-style: none;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
		background: var(--hx-color-surface-card);
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		box-sizing: border-box;
		margin: 0;
		padding: 10px 12px 9px;
	}
	.row + .row {
		border-top: 1px solid var(--hx-color-surface-card-line);
	}
	.row-text {
		min-width: 0;
		flex: 1 1 auto;
	}
	.row-title {
		display: block;
		margin: 0;
		font-size: 13px;
		font-weight: 400;
		line-height: 22px;
		color: var(--hx-color-text-dialog);
		white-space: nowrap;
	}
	.row-meta {
		display: block;
		margin: 0;
		font-size: 11px;
		font-weight: 400;
		line-height: 16px;
		color: var(--hx-color-text-muted);
		white-space: nowrap;
	}
	.row-status {
		display: inline-flex;
		flex: none;
		align-items: center;
		box-sizing: border-box;
		height: 19px;
		margin: 0;
		padding: 2px 9px;
		border: 0;
		border-radius: var(--hx-radius-pill);
		font-size: 11px;
		font-weight: 600;
		line-height: 15px;
		white-space: nowrap;
	}
	.row-status.need {
		background: var(--hx-color-chip-need);
		color: var(--hx-color-error-ink);
	}
	.row-status.run {
		background: var(--hx-color-chip-run);
		color: var(--hx-color-success-ink);
	}
	.row-status.grey {
		background: var(--hx-color-chip-grey);
		color: var(--hx-color-text-paused);
	}
</style>
