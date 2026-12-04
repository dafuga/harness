<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Blocked' };
</script>

<script lang="ts">
	type StatusDotTone = 'default' | 'error' | 'warning' | 'primary' | 'success' | 'info';

	let { label, tone = 'warning' }: { label: string; tone?: StatusDotTone } = $props();
</script>

<hx-span data-harness-component="status-dot-label" class="status-dot-label" data-tone={tone}>
	<hx-svg class="status-dot-label-dot" viewBox="0 0 8 8" aria-hidden="true">
		<hx-svg-circle class="status-dot-label-circle" cx="4" cy="4" r="3" />
	</hx-svg>
	<hx-span class="status-dot-label-text">{label}</hx-span>
</hx-span>

<style>
	.status-dot-label {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 6px;
		width: 100%;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: none;
		color: var(--hx-color-text-supporting);
		font-size: 12px;
		font-weight: 400;
		line-height: 18px;
		white-space: nowrap;
	}

	.status-dot-label-dot {
		box-sizing: border-box;
		display: block;
		flex: none;
		width: 8px;
		height: 8px;
		min-width: 0;
		margin: 0;
		padding: 0;
	}

	.status-dot-label-circle {
		fill: var(--hx-color-warning-fill);
	}

	.status-dot-label[data-tone='default'] .status-dot-label-circle {
		fill: var(--hx-color-text-supporting);
	}

	.status-dot-label[data-tone='error'] .status-dot-label-circle {
		fill: var(--hx-color-error);
	}

	.status-dot-label[data-tone='primary'] .status-dot-label-circle {
		fill: var(--hx-color-primary-fill);
	}

	.status-dot-label[data-tone='success'] .status-dot-label-circle {
		fill: var(--hx-color-success);
	}

	.status-dot-label[data-tone='info'] .status-dot-label-circle {
		fill: var(--hx-color-info);
	}

	.status-dot-label-text {
		display: inline;
		min-width: 0;
		color: inherit;
		font-size: inherit;
		font-weight: inherit;
	}
</style>
