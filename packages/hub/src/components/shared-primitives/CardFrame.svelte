<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	/** One divided row: `key` is the visible row label and must be unique within the card. */
	export type CardFrameRow = {
		key: string;
		value: string;
		/** Shows the value as a small pill badge instead of plain bold text. */
		pill?: boolean;
	};

	export const example = {
		title: 'Add a login for npm',
		rows: [
			{ key: 'Site', value: 'npmjs.com' },
			{ key: 'Computer', value: 'Studio Mac' },
			{ key: 'Time left', value: '45s', pill: true }
		] satisfies CardFrameRow[]
	};
</script>

<script lang="ts">
	let { title, rows }: { title: string; rows: CardFrameRow[] } = $props();
</script>

<hx-section class="card-frame" data-harness-component="card-frame">
	<hx-h2 class="card-frame-title">{title}</hx-h2>
	<hx-dl class="card-frame-rows">
		{#each rows as row (row.key)}
			<hx-div class="card-frame-row">
				<hx-dt class="card-frame-label">{row.key}</hx-dt>
				<hx-dd class="card-frame-dd">
					{#if row.pill}
						<hx-span class="card-frame-pill">{row.value}</hx-span>
					{:else}
						<hx-span class="card-frame-value">{row.value}</hx-span>
					{/if}
				</hx-dd>
			</hx-div>
		{/each}
	</hx-dl>
</hx-section>

<style>
	.card-frame {
		box-sizing: border-box;
		display: block;
		width: 583px;
		height: 211px;
		max-width: 100%;
		margin: 0;
		padding: 20px;
		background: var(--hx-color-surface-card);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 12px;
	}

	.card-frame-title {
		box-sizing: border-box;
		display: block;
		width: 100%;
		height: 38px;
		margin: 0;
		padding: 0 0 16px 0;
		border-bottom: 1px solid var(--hx-color-surface-card-line);
		border-radius: 0;
		color: var(--hx-color-text-dialog);
		font-size: 18px;
		font-weight: 700;
		line-height: 21px;
		white-space: nowrap;
	}

	.card-frame-rows {
		box-sizing: border-box;
		display: block;
		width: 100%;
		margin: 0;
		padding: 0;
	}

	.card-frame-row {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		width: 100%;
		height: 45px;
		margin: 0;
		padding: 0;
		border-bottom: 1px solid var(--hx-color-surface-card-line);
	}

	.card-frame-row:last-child {
		align-items: flex-end;
		height: 38px;
		border-bottom: 0;
	}

	.card-frame-label {
		box-sizing: border-box;
		display: block;
		flex: 0 0 auto;
		margin: 0;
		color: var(--hx-color-text-muted);
		font-size: 14px;
		font-weight: 400;
		line-height: 20px;
		white-space: nowrap;
	}

	.card-frame-dd {
		box-sizing: border-box;
		display: flex;
		flex: 0 0 auto;
		align-items: center;
		justify-content: flex-end;
		margin: 0 0 0 auto;
		min-width: 0;
	}

	.card-frame-value {
		display: block;
		margin: 0;
		color: var(--hx-color-text-dialog);
		font-size: 14px;
		font-weight: 700;
		line-height: 20px;
		white-space: nowrap;
	}

	.card-frame-pill {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 52px;
		height: 25px;
		min-width: 0;
		margin: 0;
		padding: 3px 12px;
		background: var(--hx-color-primary-soft);
		border: 1px solid var(--hx-color-ask-line);
		border-radius: 999px;
		color: var(--hx-color-primary-ink);
		font-size: 14px;
		font-weight: 700;
		line-height: 17px;
		white-space: nowrap;
	}
</style>
