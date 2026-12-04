<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_jfneyy2vgg -->
<script module lang="ts">
	export const example = {
		rows: [{ text: 'Email and SMS' }, { text: 'Quiet hours' }]
	};
</script>

<script lang="ts">
	import ExclusionListRow from './ExclusionListRow.svelte';

	let { rows }: { rows: { text: string }[] } = $props();
</script>

<hx-ul class="exclusion-list" data-harness-component="exclusion-list">
	{#each rows as row, index (index)}
		<ExclusionListRow text={row.text} />
	{/each}
</hx-ul>

<style>
	.exclusion-list {
		box-sizing: border-box;
		width: 528px;
		max-width: 100%;
		height: 40px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.exclusion-list :global(.exclusion-list-row) {
		position: relative;
		padding-left: 24px;
	}

	.exclusion-list :global(.exclusion-list-row)::before {
		position: absolute;
		left: 8px;
		top: 0;
		content: '•';
		color: var(--hx-color-chip-grey-text);
		font-size: 13px;
		line-height: 20px;
	}
</style>
