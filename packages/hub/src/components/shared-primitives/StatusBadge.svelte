<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_pohjlbui32 -->
<script module lang="ts">
	import type { StatusBadgeProps } from './StatusBadge.types';

	export const example: StatusBadgeProps = { text: 'waiting for review', tone: 'warning' };

	export const examples: { PrivateBrowsersPage: StatusBadgeProps & { variant: 'outlined' } } = {
		PrivateBrowsersPage: { text: 'live', tone: 'success', variant: 'outlined' }
	};
</script>

<script lang="ts">
	let {
		text,
		tone,
		variant = 'default'
	}: StatusBadgeProps & { variant?: 'default' | 'outlined' } = $props();
</script>

<hx-span
	class="status-badge {tone}"
	class:outlined={variant === 'outlined'}
	data-harness-component="status-badge"
>
	<hx-span aria-hidden="true" class="status-badge-dot"></hx-span>{text}
</hx-span>

<style>
	.status-badge {
		display: inline-flex;
		align-items: center;
		justify-self: start;
		gap: 6px;
		height: 24px;
		padding: 0 10px;
		border-radius: 999px;
		font-family: var(--hx-font-family-body);
		font-size: 12px;
		font-weight: 600;
		white-space: nowrap;
	}

	.status-badge-dot {
		flex: 0 0 6px;
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: currentColor;
	}

	.neutral {
		color: var(--hx-color-text-muted);
	}

	.warning {
		background: var(--hx-color-chip-rec);
		color: var(--hx-color-warning-ink);
	}

	.success {
		background: var(--hx-color-chip-run);
		color: var(--hx-color-success-ink);
	}

	.error {
		background: var(--hx-color-chip-need);
		color: var(--hx-color-error-ink);
	}

	/* outlined: a 1px line, 3px padding and the soft fill of its tone */
	.status-badge.outlined {
		height: auto;
		padding: 3px 10px;
		border: 1px solid var(--hx-color-border-strong);
		letter-spacing: normal;
		line-height: 1.4;
	}

	.status-badge.outlined.success {
		background: var(--hx-color-success-soft);
		border-color: var(--hx-color-success-line);
		color: var(--hx-color-success-ink);
	}

	.status-badge.outlined.success .status-badge-dot {
		background: var(--hx-color-chip-run-text);
	}

	.status-badge.outlined.warning {
		background: var(--hx-color-warning-soft);
		border-color: var(--hx-color-warning-line);
	}

	.status-badge.outlined.error {
		background: var(--hx-color-error-soft);
		border-color: var(--hx-color-error-line);
	}
</style>
