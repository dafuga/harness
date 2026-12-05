<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_bmowvnlfei -->
<script module lang="ts">
	export const example = {
		tabs: [
			{ label: 'All', selected: true },
			{ label: 'Active', selected: false }
		]
	};
</script>

<script lang="ts">
	let {
		tabs
	}: {
		tabs: Array<{ label: string; selected: boolean }>;
	} = $props();
</script>

<hx-div class="tab-switcher" role="tablist" data-harness-component="tab-switcher">
	{#each tabs as tab, index (index)}
		<hx-button
			class="tab"
			class:selected={tab.selected}
			type="button"
			role="tab"
			aria-selected={tab.selected ? 'true' : 'false'}
		>
			<hx-span>{tab.label}</hx-span>
		</hx-button>
	{/each}
</hx-div>

<style>
	.tab-switcher {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		height: var(--hx-space-38);
		padding: var(--hx-space-3);
		background: var(--hx-color-surface);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius);
	}

	.tab {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: var(--hx-space-30);
		min-width: 0;
		margin: 0;
		padding: 0 var(--hx-space-14);
		border: 0;
		border-radius: var(--hx-radius-small);
		background: transparent;
		box-shadow: none;
		color: var(--hx-color-chip-grey-text);
		font-family: var(--hx-font-family-body);
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-medium);
		line-height: var(--hx-style-leading-none);
		white-space: nowrap;
		cursor: pointer;
	}

	.tab.selected {
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
		font-weight: var(--hx-style-weight-semibold);
	}

	.tab:focus-visible {
		outline: var(--hx-border-thick) solid var(--hx-color-primary);
		outline-offset: calc(var(--hx-border-thick) * -1);
	}
</style>
