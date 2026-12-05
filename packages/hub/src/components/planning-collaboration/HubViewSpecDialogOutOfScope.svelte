<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_aik7h4nscp -->
<script module lang="ts">
	export const example = {
		title: 'Out of scope',
		rows: [{ text: 'Email and SMS' }, { text: 'Quiet hours' }]
	};
</script>

<script lang="ts">
	import ExclusionList from '../shared-primitives/ExclusionList.svelte';

	let { title, rows }: { title: string; rows: { text: string }[] } = $props();
</script>

<hx-section class="out-of-scope" data-harness-component="hub-view-spec-dialog-out-of-scope">
	<hx-h4 class="out-of-scope-title">{title}</hx-h4>
	<ExclusionList {rows} />
</hx-section>

<style>
	.out-of-scope {
		box-sizing: border-box;
		display: block;
		margin: 0;
		padding: 0;
	}

	.out-of-scope-title {
		display: block;
		box-sizing: border-box;
		margin: 0 0 4px;
		padding: 0;
		border: 0;
		color: var(--hx-color-text-dialog);
		font-size: 14px;
		font-weight: 600;
		line-height: 20px;
		white-space: nowrap;
	}
</style>
