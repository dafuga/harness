<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ietvupln4p -->
<script module lang="ts">
	export const example = {
		lines: ['git', 'push', 'origin', 'design/j8xn9q-missing-screens']
	};
</script>

<script lang="ts">
	let { lines }: { lines: string[] } = $props();
</script>

<hx-ul data-harness-component="command-line-list" class="command-line-list">
	{#each lines as line, index (index)}
		<hx-li class="command-line-list-row">{line}</hx-li>
	{/each}
</hx-ul>

<style>
	.command-line-list {
		width: 608px;
		max-width: 100%;
		margin: 0;
		padding: 0;
		list-style: none;
		box-sizing: border-box;
	}

	.command-line-list-row {
		display: block;
		width: 100%;
		margin: 0;
		padding: 0;
		font-family: var(--hx-font-family-code);
		font-size: 13px;
		font-weight: 400;
		line-height: 19px;
		color: var(--hx-color-text);
		white-space: nowrap;
	}
</style>
