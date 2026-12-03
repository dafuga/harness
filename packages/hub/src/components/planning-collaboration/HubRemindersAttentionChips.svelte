<script module lang="ts">
	export type CountKind = 'need' | 'reminder' | 'login';
	export type Count = { label: string; kind: CountKind };

	export const example: { alertLabel: string; counts: Count[] } = {
		alertLabel: 'Laptop overloaded',
		counts: [
			{ label: '3 need you', kind: 'need' },
			{ label: '2 reminders due', kind: 'reminder' },
			{ label: '1 login needed', kind: 'login' }
		]
	};
</script>

<script lang="ts">
	import AttentionChip from '../shared-primitives/AttentionChip.svelte';

	let { alertLabel, counts }: { alertLabel: string; counts: Count[] } = $props();
</script>

<div class="attention-chips" role="group">
	<span class="slot slot-alert">
		<svg class="icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
			<rect x="2" y="3" width="12" height="8" rx="1" fill="none" stroke="currentColor" />
			<path d="M5 14h6" stroke="currentColor" fill="none" />
		</svg>
		<AttentionChip label={alertLabel} />
	</span>
	{#each counts as count, index (index)}
		<span class="slot slot-{count.kind}">
			{#if count.kind === 'need'}
				<span class="dot" aria-hidden="true"></span>
			{:else if count.kind === 'reminder'}
				<svg class="icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
					<path d="M4 11V7a4 4 0 0 1 8 0v4l1 1H3z" fill="none" stroke="currentColor" />
				</svg>
			{:else}
				<svg class="icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
					<path d="M9 3h4v10H9M2 8h8M7 5l3 3-3 3" fill="none" stroke="currentColor" />
				</svg>
			{/if}
			<span class="kind-tag">{count.kind}</span>
			<AttentionChip label={count.label} />
		</span>
	{/each}
</div>

<style>
	.attention-chips {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-8);
		max-width: 100%;
	}

	.slot {
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-6);
		max-width: 100%;
		font-size: var(--hx-type-size-sm);
		color: var(--hx-color-text);
		overflow-wrap: anywhere;
	}

	.slot-alert {
		color: var(--hx-color-error);
	}

	.slot-need {
		color: var(--hx-color-error);
	}

	.slot-reminder {
		color: var(--hx-color-text-supporting);
	}

	.slot-login {
		color: var(--hx-color-primary);
	}

	.kind-tag {
		flex: none;
		font-size: var(--hx-type-size-xs);
		color: currentColor;
	}

	.icon {
		flex: none;
		width: var(--hx-space-14);
		height: var(--hx-space-14);
		color: currentColor;
	}

	.dot {
		flex: none;
		width: var(--hx-space-6);
		height: var(--hx-space-6);
		border-radius: var(--hx-radius-round);
		background: currentColor;
	}

	@media (max-width: 600px) {
		.attention-chips {
			gap: var(--hx-space-6);
		}

		.slot {
			font-size: var(--hx-type-size-xs);
		}
	}
</style>
