<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import type { ComputerRunRow } from './ComputersPage.types';

	let { rows }: { rows: readonly ComputerRunRow[] } = $props();
</script>

{#each rows as run (run.key)}
	<hx-div class="hx-run-row">
		<hx-span class="hx-icon" aria-hidden="true">
			{#if run.lead === 'agents'}
				<hx-svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
					<hx-svg-circle cx="9" cy="8.5" r="3.2" /><hx-svg-path
						d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"
					/><hx-svg-circle cx="16.8" cy="9.5" r="2.3" /><hx-svg-path
						d="M16.5 14.3c2 .4 3.5 1.8 4 4.2"
					/>
				</hx-svg>
			{:else}
				<hx-svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
					<hx-svg-circle cx="12" cy="12" r="8.5" /><hx-svg-path d="m8.5 12.2 2.4 2.4 4.6-5" />
				</hx-svg>
			{/if}
		</hx-span>
		<hx-div class="hx-run-copy">
			<hx-strong>{run.title}</hx-strong><hx-span class="hx-muted">{run.sub}</hx-span>
		</hx-div>
		{#if run.end}<hx-span class="hx-muted">{run.end}</hx-span>{/if}
	</hx-div>
{/each}
