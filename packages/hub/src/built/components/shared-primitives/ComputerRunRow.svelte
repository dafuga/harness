<!-- @harness-uid u_comprunrow1 -->
<script lang="ts">
	import type { ComputerRunRowItem } from '../../pages/HubComputersPage.types';

	let { run }: { run: ComputerRunRowItem } = $props();
</script>

<div class="hx-run-row">
	<span class="hx-icon" aria-hidden="true">
		{#if run.lead === 'agents'}
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
				<circle cx="9" cy="8.5" r="3.2" /><path
					d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"
				/><circle cx="16.8" cy="9.5" r="2.3" /><path d="M16.5 14.3c2 .4 3.5 1.8 4 4.2" />
			</svg>
		{:else}
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
				<circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-5" />
			</svg>
		{/if}
	</span>
	<div class="hx-run-copy">
		<strong>{run.title}</strong><span class="hx-muted">{run.sub}</span>
	</div>
	{#if run.end}<span class="hx-muted hx-run-end">{run.end}</span>{/if}
</div>
