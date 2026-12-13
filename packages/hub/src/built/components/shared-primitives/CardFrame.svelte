<script lang="ts">
	let { heading = "", count = "", rows = [] }: { heading: string; count: string; rows: { title: string; dueLabel: string; sourceLabel: string }[] } = $props();
</script>

<section class="card-frame" data-part="CardFrame">
	<header class="card-frame-header">
		<h2 class="card-frame-heading">{heading}</h2>
		<span class="card-frame-count">{count}</span>
	</header>

	{#if rows.length === 0}
		<p class="card-frame-empty">No items</p>
	{:else}
		<ul class="card-frame-rows">
			{#each rows as row}
				<li class="card-frame-row">
					<span class="row-title">{row.title}</span>
					<div class="row-meta">
						<span class="row-due">{row.dueLabel}</span>
						<span class="row-source">{row.sourceLabel}</span>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.card-frame {
		font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
		background-color: #ffffff;
		border: 1px solid #e2e1dc;
		border-radius: 16px;
		padding: 18px;
		color: #141824;
		box-sizing: border-box;
	}

	.card-frame-header {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 14px;
	}

	.card-frame-heading {
		margin: 0;
		font-size: 16px;
		line-height: 1.3;
		font-weight: 700;
		color: #141824;
	}

	.card-frame-count {
		font-size: 13px;
		line-height: 1.3;
		font-weight: 600;
		color: #5f5c52;
	}

	.card-frame-rows {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.card-frame-row {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding-top: 10px;
		border-top: 1px solid #eeede8;
	}

	.card-frame-row:first-child {
		padding-top: 0;
		border-top: 0;
	}

	.row-title {
		font-size: 14px;
		line-height: 1.35;
		font-weight: 600;
		color: #141824;
	}

	.row-meta {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		font-size: 12px;
		line-height: 1.35;
		color: #5f5c52;
	}

	.card-frame-empty {
		margin: 0;
		font-size: 13px;
		color: #5f5c52;
	}
</style>
