<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->

<script module lang="ts">
	export const example = {
		title: 'Reminders',
		groups: ['Work', 'Personal']
	};
</script>

<script lang="ts">
	let { title, groups }: { title: string; groups: string[] } = $props();
</script>

<hx-div class="section-heading">
	<hx-h1 class="section-heading-title">{title}</hx-h1>
	<hx-div class="section-heading-groups">
		{#each groups as label (label)}
			<hx-strong class="section-heading-label">{label}</hx-strong>
		{/each}
	</hx-div>
</hx-div>

<style>
	.section-heading {
		display: grid;
		gap: var(--hx-space-12);
		color: var(--hx-color-text);
	}

	.section-heading-title {
		margin: 0;
		font-size: var(--hx-type-size-lg);
		font-weight: 700;
		color: var(--hx-color-text);
	}

	.section-heading-groups {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--hx-space-8);
	}

	.section-heading-label {
		font-size: var(--hx-type-size-sm);
		font-weight: 700;
		color: var(--hx-color-text);
	}
</style>
