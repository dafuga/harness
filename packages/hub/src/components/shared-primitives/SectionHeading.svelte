<script module lang="ts">
	export const example = {
		title: 'Reminders',
		groups: ['Work', 'Personal']
	};
</script>

<script lang="ts">
	let {
		title,
		groups
	}: {
		title: string;
		groups: string[];
	} = $props();
</script>

<header class="section-heading">
	<h2 class="section-heading-title">{title}</h2>
	<div class="section-heading-groups">
		{#each groups as group (group)}
			<h3 class="section-heading-group">{group}</h3>
		{/each}
	</div>
</header>

<style>
	.section-heading {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-8);
	}

	.section-heading-title,
	.section-heading-group {
		margin: 0;
		color: var(--hx-color-text);
		font-weight: var(--hx-style-weight-semibold);
		font-size: var(--hx-type-size-sm);
		line-height: 1.3;
		overflow-wrap: anywhere;
	}

	.section-heading-title {
		font-size: var(--hx-type-size-base);
	}

	.section-heading-groups {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--hx-space-12);
	}
</style>
