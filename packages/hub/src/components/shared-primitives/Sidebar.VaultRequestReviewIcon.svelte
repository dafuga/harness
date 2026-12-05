<!-- @harness-tier molecule -->
<!-- @harness-uid u_hfjbd7lkr5 -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import DefaultIcon from './Sidebar.DefaultIcon.svelte';

	let { index }: { index?: number } = $props();
</script>

<!-- The VaultRequestReviewDialog design icons (24px grid), drawn for the `vault-request-review-dialog` variant only. -->
{#if index === 0}
	<hx-svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true"
		><hx-svg-path d="M3 11l9-8 9 8v10H3z" /></hx-svg
	>
{:else if index === 1}
	<hx-svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true"
		><hx-svg-path d="M4 4h6v16H4zM14 4h6v10h-6z" /></hx-svg
	>
{:else if index === 2}
	<hx-svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true"
		><hx-svg-path d="M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4" /></hx-svg
	>
{:else if index === 3}
	<hx-svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true"
		><hx-svg-rect x="4" y="8" width="16" height="11" rx="3" /><hx-svg-path d="M12 4v4" /></hx-svg
	>
{:else if index === 4}
	<hx-svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true"
		><hx-svg-path d="M3 6h7l2 2h9v11H3z" /></hx-svg
	>
{:else if index === 5}
	<hx-svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true"
		><hx-svg-rect x="4" y="5" width="16" height="15" rx="2" /><hx-svg-path
			d="M4 10h16M9 3v4M15 3v4"
		/></hx-svg
	>
{:else if index === 6}
	<hx-svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true"
		><hx-svg-path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7" /></hx-svg
	>
{:else if index === undefined}
	<hx-svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true"
		><hx-svg-path d="M4 8h10M18 8h2M4 16h2M10 16h10" /></hx-svg
	>
{:else}
	<DefaultIcon {index} />
{/if}
