<!-- @harness-tier molecule -->
<!-- @harness-uid u_hfjbd7lkr5 -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import DefaultIcon from './Sidebar.DefaultIcon.svelte';

	let { index }: { index?: number } = $props();
</script>

<!-- The VaultRequestsPage design icons, drawn for the `vault-requests` variant only. -->
{#if index === 0}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-path
			d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z"
		/></hx-svg
	>
{:else if index === 1}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-rect x="2.5" y="3" width="3" height="10" rx=".6" /><hx-svg-rect
			x="6.5"
			y="3"
			width="3"
			height="10"
			rx=".6"
		/><hx-svg-path d="M11.2 3.4l2.3.6-1.9 9.2-2.3-.6z" /></hx-svg
	>
{:else if index === 2}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-path d="M4 11V7a4 4 0 0 1 8 0v4l1 1.3H3z" /><hx-svg-path d="M6.5 13.5h3" /></hx-svg
	>
{:else if index === 3}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-rect x="3" y="5" width="10" height="8" rx="2" /><hx-svg-path d="M8 5V3" /><hx-svg-path
			d="M6 9h.01M10 9h.01"
		/></hx-svg
	>
{:else if index === 4}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-path
			d="M2.5 4.5a1 1 0 0 1 1-1h2.6l1.4 1.5h5a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"
		/></hx-svg
	>
{:else if index === 5}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-rect x="2.5" y="3.5" width="11" height="10" rx="1.5" /><hx-svg-path
			d="M2.5 6.5h11M5.5 2v2.5M10.5 2v2.5"
		/></hx-svg
	>
{:else if index === 6}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-path d="M4 2.5h5l3 3v8H4z" /><hx-svg-path d="M6.5 9h3M6.5 11.5h3" /></hx-svg
	>
{:else}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-path d="M3 5h10M3 11h10" /><hx-svg-circle cx="6" cy="5" r="1.5" /><hx-svg-circle
			cx="10"
			cy="11"
			r="1.5"
		/></hx-svg
	>
{/if}
