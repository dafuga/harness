<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { HUB_AREA_ICON, HUB_SCOPES } from '$reports/lib/projects-sessions/hub-home/hubScope';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';

	let {
		value,
		onChange,
		compact = false,
		iconsOnly = false
	}: {
		value: HubScope;
		onChange: (next: HubScope) => void;
		iconsOnly?: boolean;
		compact?: boolean;
	} = $props();

	const WORDS: Record<HubScope, string> = { work: 'Work', personal: 'Personal', both: 'Both' };
	const segments = $derived(
		(iconsOnly ? (['both', 'work', 'personal'] as const) : HUB_SCOPES).map((id) => ({
			id,
			word: WORDS[id]
		}))
	);

	function select(next: HubScope): void {
		onChange(next);
	}
</script>

<hx-div
	class={iconsOnly ? 'seg ics' : 'hs-scope'}
	data-part="ScopeSwitch"
	data-harness-component="scope-switch"
	role="group"
	aria-label="Show work, personal or both"
	data-compact={compact}
>
	{#each segments as segment (segment.id)}
		<hx-button
			type="button"
			class={iconsOnly ? (value === segment.id ? 'on' : '') : 'hs-scope-segment'}
			aria-label={iconsOnly && segment.id === 'both' ? 'All' : segment.word}
			title={iconsOnly ? segment.word : undefined}
			data-scope={segment.id}
			aria-pressed={value === segment.id ? 'true' : 'false'}
			onclick={() => select(segment.id)}
		>
			{#if segment.id !== 'both'}
				<hx-svg class="hs-scope-icon" viewBox="0 0 24 24" aria-hidden="true">
					<hx-svg-path d={HUB_AREA_ICON[segment.id]} />
				</hx-svg>
			{/if}
			{#if !iconsOnly}<hx-span>{segment.word}</hx-span>{:else if segment.id === 'both'}<hx-svg
					class="hs-scope-icon"
					viewBox="0 0 24 24"
					aria-hidden="true"
					><hx-svg-path
						d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8zM4 12.2l8 4.3 8-4.3M4 16.2l8 4.3 8-4.3"
					/></hx-svg
				>{/if}
		</hx-button>
	{/each}
</hx-div>
