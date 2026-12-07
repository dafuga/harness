<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_pohjlbui32 -->
<script module lang="ts">
	import type { StatusBadgeProps } from './StatusBadge.types';

	export const example: StatusBadgeProps = { text: 'waiting for review', tone: 'warning' };

	export const examples = {
		HubMembersPage: {
			text: 'Pending',
			tone: 'warning',
			variant: 'compact'
		} satisfies StatusBadgeProps
	};
</script>

<script lang="ts">
	let { text, tone, variant = 'default' }: StatusBadgeProps = $props();
</script>

<hx-span
	class="status-badge {tone}"
	class:compact={variant === 'compact'}
	data-harness-component="status-badge"
>
	{#if variant !== 'compact'}<hx-span aria-hidden="true" class="status-badge-dot"
		></hx-span>{/if}{text}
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

	.status-badge.compact {
		height: auto;
		margin: 0;
		padding: 2px 8px;
		border: 0;
		line-height: normal;
		letter-spacing: normal;
	}

	.status-badge.compact.success {
		background: var(--hx-color-success-soft);
	}

	.status-badge.compact.warning {
		background: var(--hx-color-warning-soft);
	}

	.status-badge.compact.error {
		background: var(--hx-color-error-soft);
	}
</style>
