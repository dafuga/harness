<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_evjfhc5pmo -->
<script module lang="ts">
	export const example = { label: 'All', count: '5' };

	export const examples = {
		HubWorkDialog: {
			label: 'Show done',
			count: '',
			variant: 'outlined' as const,
			pressed: false
		}
	};
</script>

<script lang="ts">
	let {
		label,
		count,
		variant = 'filled',
		pressed
	}: {
		label: string;
		count: string;
		variant?: 'filled' | 'outlined';
		pressed?: boolean;
	} = $props();
</script>

<hx-button
	class="status-filter-chip"
	class:status-filter-chip-outlined={variant === 'outlined'}
	aria-label={label}
	aria-pressed={pressed}
>
	<hx-span class="status-filter-chip-label">{label}</hx-span>
	<hx-span class="status-filter-chip-count">{count}</hx-span>
</hx-button>

<style>
	.status-filter-chip {
		display: inline-flex;
		align-items: center;
		gap: 9px;
		box-sizing: border-box;
		height: 30px;
		min-width: 0;
		margin: 0;
		padding: 0 12px;
		border: 1px solid var(--hx-color-text);
		border-radius: 999px;
		background: var(--hx-color-text);
		color: var(--panel);
		font-family: var(--hx-font-family-body);
		font-size: 13px;
		font-synthesis: none;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
	}

	.status-filter-chip-label,
	.status-filter-chip-count {
		color: var(--panel);
		font-family: var(--hx-font-family-body);
		font-synthesis: none;
		font-size: 13px;
		font-weight: 600;
		white-space: nowrap;
	}

	/* The outlined variant: an unselected toggle on the card surface. */
	.status-filter-chip.status-filter-chip-outlined {
		height: 29px;
		padding: 6px 12px;
		border: 1px solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text-muted);
		font-size: 12px;
		line-height: normal;
		letter-spacing: normal;
	}

	.status-filter-chip.status-filter-chip-outlined .status-filter-chip-label,
	.status-filter-chip.status-filter-chip-outlined .status-filter-chip-count {
		color: var(--hx-color-text-muted);
		font-size: 12px;
		font-weight: 600;
		line-height: normal;
		letter-spacing: normal;
	}

	/* An empty count has no box, so the label alone sets the chip's width. */
	.status-filter-chip.status-filter-chip-outlined .status-filter-chip-count:empty {
		display: none;
	}
</style>
