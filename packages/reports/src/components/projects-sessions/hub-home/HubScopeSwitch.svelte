<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_mtry4eusj7 -->
<script lang="ts">
	import { HUB_AREA_ICON, HUB_SCOPES } from '$reports/lib/projects-sessions/hub-home/hubScope';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';

	let {
		value,
		onChange,
		compact = false
	}: { value: HubScope; onChange: (next: HubScope) => void; compact?: boolean } = $props();

	const WORDS: Record<HubScope, string> = { work: 'Work', personal: 'Personal', both: 'Both' };
	const segments = $derived(HUB_SCOPES.map((id) => ({ id, word: WORDS[id] })));

	function select(next: HubScope): void {
		onChange(next);
	}
</script>

<hx-div
	class="hs-scope"
	role="group"
	aria-label="Show work, personal or both"
	data-compact={compact}
>
	{#each segments as segment (segment.id)}
		<hx-button
			type="button"
			class="hs-scope-segment"
			data-scope={segment.id}
			aria-pressed={value === segment.id ? 'true' : 'false'}
			onclick={() => select(segment.id)}
		>
			{#if segment.id !== 'both'}
				<hx-svg class="hs-scope-icon" viewBox="0 0 24 24" aria-hidden="true">
					<hx-svg-path d={HUB_AREA_ICON[segment.id]} />
				</hx-svg>
			{/if}
			<hx-span>{segment.word}</hx-span>
		</hx-button>
	{/each}
</hx-div>
