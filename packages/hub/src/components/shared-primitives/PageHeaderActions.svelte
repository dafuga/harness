<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_3pzocxbeet -->
<script module lang="ts">
	export const example = {
		variant: 'plans-page' as const,
		primaryLabel: 'New plan',
		closeLabel: 'Close'
	};
</script>

<script lang="ts">
	import type { PageHeaderVariant } from './PageHeader.types';

	let {
		variant,
		primaryLabel,
		closeLabel
	}: { variant: PageHeaderVariant; primaryLabel?: string; closeLabel?: string } = $props();
</script>

{#if variant === 'plans-page'}
	{#if primaryLabel}
		<hx-button type="button" class="plans-new">
			<hx-svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"
				><hx-svg-path
					d="M8 3v10M3 8h10"
					stroke="currentColor"
					stroke-width="1.8"
					fill="none"
					stroke-linecap="round"
				></hx-svg-path></hx-svg
			>
			{primaryLabel}
		</hx-button>
	{/if}
	<hx-button type="button" class="plans-close" aria-label={closeLabel}>
		<hx-svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"
			><hx-svg-path
				d="M4 4l8 8M12 4l-8 8"
				stroke="currentColor"
				stroke-width="1.8"
				fill="none"
				stroke-linecap="round"
			></hx-svg-path></hx-svg
		>
	</hx-button>
{:else if variant === 'agents-dialog'}
	<hx-button type="button" class="agents-close" aria-label={closeLabel}>
		<hx-svg
			width="14"
			height="14"
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.6"
			stroke-linecap="round"
			aria-hidden="true"
			focusable="false"
		>
			<hx-svg-path d="M4 4l8 8M12 4l-8 8"></hx-svg-path>
		</hx-svg>
	</hx-button>
{/if}
