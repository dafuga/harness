<script lang="ts">
let { title = "", groups = [] }: { title: string; groups: string[] } = $props();
</script>

<header class="section-heading" data-part="SectionHeading">
	<h2 class="section-heading__title">{title}</h2>
	{#if groups.length > 0}
		<ul class="section-heading__groups">
			{#each groups as group}
				<li class="section-heading__group">{group}</li>
			{/each}
		</ul>
	{/if}
</header>

<style>
	.section-heading {
		display: flex;
		flex-direction: column;
		gap: 8px;
		font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
		color: #141923;
	}

	.section-heading__title {
		margin: 0;
		font-size: 1.5rem;
		font-weight: 700;
		line-height: 1.2;
		letter-spacing: -0.02em;
		color: #141923;
	}

	.section-heading__groups {
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-wrap: wrap;
		gap: 6px 16px;
	}

	.section-heading__group {
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.35;
		color: #4b5563;
	}
</style>
