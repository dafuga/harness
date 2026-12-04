<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		initials: 'CS',
		name: 'Chief of Staff',
		status: 'Working',
		detail: 'Watching 9 sessions · Studio Mac',
		actionLabel: 'Open chat'
	};
</script>

<script lang="ts">
	let {
		initials,
		name,
		status,
		detail,
		actionLabel,
		onOpen
	}: {
		initials: string;
		name: string;
		status: string;
		detail: string;
		actionLabel: string;
		onOpen?: () => void;
	} = $props();
</script>

<hx-div class="card-frame" data-harness-component="card-frame">
	<hx-div class="card-frame__header">
		<hx-span class="card-frame__avatar">{initials}</hx-span>
		<hx-div class="card-frame__title">
			<hx-div class="card-frame__name-row">
				<hx-span class="card-frame__name">{name}</hx-span>
				<hx-span class="card-frame__status">
					<hx-span class="card-frame__dot" aria-hidden="true"></hx-span>
					{status}
				</hx-span>
			</hx-div>
			<hx-span class="card-frame__detail">{detail}</hx-span>
		</hx-div>
	</hx-div>
	<hx-button class="card-frame__action" type="button" onclick={() => onOpen?.()}
		>{actionLabel}</hx-button
	>
</hx-div>

<style>
	.card-frame {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		width: 376px;
		max-width: 100%;
		min-height: 130px;
		margin: 0;
		padding: 16px;
		border: 1px solid var(--hx-color-border);
		border-radius: 10px;
		background: var(--hx-color-surface);
	}

	.card-frame__header {
		display: flex;
		align-items: center;
		gap: 12px;
		min-width: 0;
	}

	.card-frame__avatar {
		box-sizing: border-box;
		display: inline-flex;
		flex: 0 0 36px;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		margin: 0;
		padding: 0;
		border: 1px solid var(--hx-color-success-line);
		border-radius: 999px;
		background: var(--hx-color-selected);
		color: var(--hx-color-success-ink);
		font-size: 12px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
	}

	.card-frame__title {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.card-frame__name-row {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.card-frame__name {
		color: var(--hx-color-text);
		font-size: 13px;
		font-weight: 600;
		line-height: 18px;
		white-space: nowrap;
	}

	.card-frame__status {
		box-sizing: border-box;
		display: inline-flex;
		flex: 0 0 auto;
		align-items: center;
		gap: 5px;
		height: 18px;
		margin: 0;
		padding: 0 7px;
		border: 0;
		border-radius: 999px;
		background: var(--hx-color-selected);
		color: var(--hx-color-success-ink);
		font-size: 11px;
		font-weight: 400;
		line-height: 18px;
		white-space: nowrap;
	}

	.card-frame__dot {
		display: inline-block;
		flex: 0 0 6px;
		width: 6px;
		height: 6px;
		border-radius: 999px;
		background: var(--hx-color-success-ink);
	}

	.card-frame__detail {
		color: var(--hx-color-text-muted);
		font-size: 12px;
		font-weight: 400;
		line-height: 16px;
		white-space: nowrap;
	}

	.card-frame__action {
		box-sizing: border-box;
		display: flex;
		width: 100%;
		min-width: 0;
		height: 42px;
		margin: auto 0 0;
		padding: 0 16px;
		align-items: center;
		justify-content: center;
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 8px;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		cursor: pointer;
		font-family: inherit;
		font-size: 13px;
		font-weight: 400;
		line-height: 18px;
		white-space: nowrap;
	}
</style>
