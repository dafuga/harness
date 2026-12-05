<!-- @harness-tier molecule -->
<!-- @harness-uid u_hfjbd7lkr5 -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { index }: { index?: number } = $props();
</script>

<!-- The HubMembersPage design icons (16 grid), drawn for the `hub-members-page` variant only; index 7 is Plans, undefined is Settings. -->
{#if index === 0}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-path d="M2.5 7.5 8 3l5.5 4.5V13a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5z" /></hx-svg
	>
{:else if index === 1}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-path d="M3 4h10M3 8h10M3 12h6" /></hx-svg
	>
{:else if index === 2}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-path d="M4 11V7a4 4 0 0 1 8 0v4l1 1H3z" /><hx-svg-path d="M6.5 13.5h3" /></hx-svg
	>
{:else if index === 3}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-path d="M5 4h8M5 8h8M5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01" /></hx-svg
	>
{:else if index === 4}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-circle cx="8" cy="6" r="3" /><hx-svg-path d="M3 14a5 5 0 0 1 10 0" /></hx-svg
	>
{:else if index === 5}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-path
			d="M2.5 4.5a1 1 0 0 1 1-1h3l1.5 1.5h4.5a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"
		/></hx-svg
	>
{:else if index === 6}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-rect x="2.5" y="3.5" width="11" height="10" rx="1.5" /><hx-svg-path
			d="M2.5 7h11"
		/></hx-svg
	>
{:else if index === 7}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-rect x="3.5" y="2.5" width="9" height="11" rx="1.5" /><hx-svg-path
			d="M6 6h4M6 9h4"
		/></hx-svg
	>
{:else}
	<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
		><hx-svg-circle cx="8" cy="8" r="2.5" /><hx-svg-path
			d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"
		/></hx-svg
	>
{/if}
