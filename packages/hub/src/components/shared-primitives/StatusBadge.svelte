<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Needs you', tone: 'error' };
</script>

<script lang="ts">
	type StatusBadgeTone = 'default' | 'error' | 'warning' | 'primary' | 'success' | 'info';

	let {
		label,
		tone = 'error'
	}: {
		/** Visible status text such as Needs you, Blocked, Due now, Overloaded or Fine. */
		label: string;
		/** Colour variant; defaults to the crop's error tone. */
		tone?: StatusBadgeTone;
	} = $props();
</script>

<hx-span data-harness-component="status-badge" class="status-badge" data-tone={tone}
	>{label}</hx-span
>

<style>
	.status-badge {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: 20px;
		min-width: 0;
		margin: 0;
		padding: 3px 8px;
		border: 0;
		border-radius: 4px;
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text-supporting);
		font-size: 10px;
		font-weight: 700;
		line-height: 14px;
		white-space: nowrap;
	}

	.status-badge[data-tone='error'] {
		background: var(--hx-color-error-soft);
		color: var(--hx-color-error-ink);
	}

	.status-badge[data-tone='warning'] {
		background: var(--hx-color-warning-soft);
		color: var(--hx-color-warning-ink);
	}

	.status-badge[data-tone='primary'] {
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
	}

	.status-badge[data-tone='success'] {
		background: var(--hx-color-success-soft);
		color: var(--hx-color-success-ink);
	}

	.status-badge[data-tone='info'] {
		background: var(--hx-color-info-soft);
		color: var(--hx-color-info-ink);
	}
</style>
