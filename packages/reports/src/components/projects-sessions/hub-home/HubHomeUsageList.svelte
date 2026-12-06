<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_tnumansly4 -->
<script lang="ts">
	import type { HubUsageRow } from './hubUsageRows.types';

	let { title, rows }: { title: string; rows: HubUsageRow[] } = $props();
</script>

<hx-div class="hh-usage-column">
	<hx-h3 class="hh-usage-heading">{title}</hx-h3>
	<hx-ul class="hh-usage-list" aria-label={title}>
		{#each rows as row (row.id)}
			<hx-li class="hh-usage-row">
				<hx-span class="hh-usage-name" title={row.name}>{row.name}</hx-span>
				<hx-span class="hh-usage-tokens">{row.tokens}</hx-span>
				<hx-span class="hh-usage-share">{row.share}</hx-span>
				<hx-span class="hh-usage-bar" aria-hidden="true"
					><hx-span style:width={`${row.fill}%`}></hx-span></hx-span
				>
			</hx-li>
		{/each}
	</hx-ul>
</hx-div>
