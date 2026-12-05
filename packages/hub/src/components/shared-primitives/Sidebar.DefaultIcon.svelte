<!-- @harness-tier molecule -->
<!-- @harness-uid u_hfjbd7lkr5 -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { index }: { index?: number } = $props();
</script>

<!-- Nav icons are fixed design markup chosen by nav position (0-6 in order, 7 for Settings). -->
{#if index === 0}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-path
			d="M2.5 7.2 8 2.6l5.5 4.6v6.2a.7.7 0 0 1-.7.7H9.5V10h-3v4H3.2a.7.7 0 0 1-.7-.7z"
		/></hx-svg
	>
{:else if index === 1}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-rect x="2.5" y="3" width="3" height="10" rx=".6" /><hx-svg-rect
			x="6.5"
			y="3"
			width="3"
			height="6.5"
			rx=".6"
		/><hx-svg-rect x="10.5" y="3" width="3" height="8" rx=".6" /></hx-svg
	>
{:else if index === 2}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-path d="M4 10.5V7a4 4 0 0 1 8 0v3.5l1.2 1.5H2.8z" /><hx-svg-path
			d="M6.5 14h3"
		/></hx-svg
	>
{:else if index === 3}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-rect x="3" y="5" width="10" height="8" rx="2" /><hx-svg-path
			d="M8 5V2.8M1.5 8.5v1.5M14.5 8.5v1.5M6 9h.01M10 9h.01"
		/></hx-svg
	>
{:else if index === 4}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-path
			d="M2.5 4.2a1 1 0 0 1 1-1h2.6l1.4 1.5h5a1 1 0 0 1 1 1v6.3a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"
		/></hx-svg
	>
{:else if index === 5}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-rect x="2.5" y="3.5" width="11" height="10" rx="1.5" /><hx-svg-path
			d="M2.5 7h11M5.5 2v3M10.5 2v3"
		/></hx-svg
	>
{:else if index === 6}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-path d="M4 2.5h5.2L12.5 5.8v7.7H4z" /><hx-svg-path
			d="M6.5 8.5h3.5M6.5 11h3.5"
		/></hx-svg
	>
{:else}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-path d="M2.5 5h11M2.5 11h11" /><hx-svg-circle
			class="sidebar-knob"
			cx="6"
			cy="5"
			r="1.6"
		/><hx-svg-circle class="sidebar-knob" cx="10.5" cy="11" r="1.6" /></hx-svg
	>
{/if}
