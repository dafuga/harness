<!-- @harness-uid u_nlafdqo36k -->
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
	<h2 class="section-heading__title">{title}</h2>
	<div class="section-heading__groups">
		{#each groups as group (group)}
			<h3 class="section-heading__group">{group}</h3>
		{/each}
	</div>
</header>

<style>
	.section-heading {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--hx-space-12);
		color: var(--hx-color-text);
	}

	.section-heading__title {
		margin: 0;
		font-size: var(--hx-type-size-3xl);
		font-weight: var(--hx-style-weight-semibold);
		line-height: var(--hx-style-leading-tight);
		letter-spacing: var(--hx-style-tracking-tight);
	}

	.section-heading__groups {
		display: flex;
		flex-wrap: wrap;
		gap: var(--hx-space-24);
	}

	.section-heading__group {
		margin: 0;
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		color: var(--hx-color-text);
	}
</style>
