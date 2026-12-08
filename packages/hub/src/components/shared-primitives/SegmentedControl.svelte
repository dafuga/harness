<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		options: [
			{ label: 'Soonest first', selected: true },
			{ label: 'By project', selected: false }
		]
	};
</script>

<script lang="ts">
	let { options }: { options: { label: string; selected: boolean }[] } = $props();

	let picked = $state<number | null>(null);
	const active = $derived(picked ?? options.findIndex((option) => option.selected));
</script>

<hx-div class="segmented-control" role="group" data-harness-component="segmented-control">
	{#each options as option, index (index)}
		<hx-button
			type="button"
			class="segmented-option"
			aria-pressed={index === active ? 'true' : 'false'}
			onclick={() => (picked = index)}>{option.label}</hx-button
		>
	{/each}
</hx-div>

<style>
	.segmented-control {
		display: inline-flex;
		align-items: stretch;
		gap: 4px;
		margin: 0;
		padding: 0;
	}

	.segmented-option {
		appearance: none;
		box-sizing: border-box;
		box-shadow: none;
		flex: 0 0 auto;
		margin: 0;
		min-width: 0;
		min-height: 0;
		height: 26px;
		border: 0;
		border-radius: 7px;
		padding: 6px 14px;
		background: none;
		color: var(--hx-color-text-paused);
		cursor: pointer;
		font-family: inherit;
		font-size: 12px;
		font-weight: 600;
		letter-spacing: normal;
		line-height: normal;
		text-decoration: none;
		text-shadow: none;
		text-transform: none;
		white-space: nowrap;
	}

	.segmented-option:first-child {
		width: 101px;
	}

	.segmented-option:last-child {
		width: 88px;
	}

	.segmented-option[aria-pressed='true'] {
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text-dialog);
	}
</style>
