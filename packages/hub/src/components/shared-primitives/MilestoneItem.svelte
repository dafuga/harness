<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_kpfzjrou7c -->
<script module lang="ts">
	export const example = { text: 'Agree the five sections — Done' };
</script>

<script lang="ts">
	import type { MilestoneItemProps } from './MilestoneItem.types';

	let { text, done = true }: MilestoneItemProps = $props();
</script>

<hx-div data-harness-component="milestone-item" class="milestone-item">
	<hx-svg
		class="milestone-icon"
		class:milestone-icon-open={!done}
		viewBox="0 0 16 16"
		aria-hidden="true"
	>
		<hx-svg-circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5" fill="none" />
		{#if done}
			<hx-svg-path
				d="M5.2 8.2l2 2 3.6-4"
				stroke="currentColor"
				stroke-width="1.6"
				fill="none"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		{/if}
	</hx-svg>
	<hx-span class="milestone-text">{text}</hx-span>
</hx-div>

<style>
	.milestone-item {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}

	.milestone-icon {
		box-sizing: border-box;
		flex: none;
		width: 14px;
		height: 14px;
		padding: 0;
		margin: 0;
		color: var(--hx-color-success-ink);
	}

	.milestone-icon-open {
		color: var(--hx-color-text-muted);
	}

	.milestone-text {
		margin: 0;
		padding: 0;
		font-size: 12px;
		font-weight: 400;
		line-height: 18px;
		white-space: nowrap;
		color: var(--hx-color-chip-grey-text);
	}
</style>
