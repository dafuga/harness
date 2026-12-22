<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import Select from '../../shared-primitives/Select.svelte';
	import type { ListRowControl } from './listRow.types';
	let {
		name,
		value,
		options = [],
		as = 'choices',
		id,
		status,
		disabled = false,
		changed
	}: ListRowControl & { name: string } = $props();
</script>

{#if value === null}
	<hx-span class="status">{status ?? 'Unavailable'}</hx-span>
{:else if typeof value === 'boolean'}
	<hx-button
		type="button"
		class="switch"
		role="switch"
		aria-label={name}
		aria-checked={value}
		disabled={disabled || !changed}
		onclick={() => changed?.(!value)}
		><hx-span class="track" aria-hidden="true"></hx-span></hx-button
	>
{:else if as === 'select' && options.length > 0}
	<Select
		class="inp"
		{id}
		label={name}
		{value}
		disabled={disabled || !changed}
		onchange={(event) => changed?.(event.currentTarget.value)}
	>
		{#each options as option (option.value)}
			<hx-option value={option.value}>{option.label}</hx-option>
		{/each}
	</Select>
{:else if options.length > 0}
	<hx-div class="choices" role="group" aria-label={name}>
		{#each options as option (option.value)}
			<hx-button
				type="button"
				aria-pressed={option.value === value}
				disabled={disabled || !changed}
				onclick={() => changed?.(option.value)}>{option.label}</hx-button
			>
		{/each}
	</hx-div>
{:else}
	<hx-span class="status">{value || status || 'Unavailable'}</hx-span>
{/if}

<style>
	.status {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-medium);
	}
	button {
		font: inherit;
		background: none;
		border: 0;
		cursor: pointer;
		color: var(--hx-color-text-muted);
		min-height: 44px;
		padding: 0 var(--hx-space-10);
		border-radius: var(--hx-radius-pill);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-medium);
		white-space: nowrap;
	}
	button:disabled {
		opacity: var(--hx-opacity-disabled);
		cursor: not-allowed;
	}
	button:focus-visible,
	.inp:focus-visible {
		outline: var(--hx-border-thick) solid var(--hx-color-primary);
		outline-offset: var(--hx-space-2);
	}
	.choices {
		display: inline-flex;
		flex-wrap: wrap;
		gap: var(--hx-space-1);
		max-width: 100%;
		padding: var(--hx-space-3);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface);
	}
	[aria-pressed='true'] {
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
		font-weight: var(--hx-style-weight-semibold);
	}
	.inp {
		min-height: 44px;
		max-width: 100%;
		padding: var(--hx-space-4) var(--hx-space-12);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-compact);
		background: var(--hx-color-inset);
		color: var(--hx-color-text);
		font: inherit;
		font-size: var(--hx-type-size-xs);
	}
	.inp:disabled {
		opacity: var(--hx-opacity-disabled);
		cursor: not-allowed;
	}
	.switch {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: var(--hx-space-44);
		padding: 0;
	}
	.track {
		display: block;
		box-sizing: border-box;
		background: color-mix(in srgb, var(--hx-color-text) 14%, var(--hx-color-surface));
		box-shadow: inset 0 0 0 var(--hx-border-thin) var(--hx-color-border);
		border-radius: var(--hx-radius-pill);
		width: 46px;
		height: 27px;
		padding: var(--hx-space-2);
		transition: background var(--hx-motion-fast) var(--hx-motion-ease);
	}
	.track::before {
		content: '';
		display: block;
		width: 21px;
		height: 21px;
		background: var(--hx-color-text-muted);
		border-radius: var(--hx-radius-round);
		transition:
			transform var(--hx-motion-fast) var(--hx-motion-ease),
			background var(--hx-motion-fast) var(--hx-motion-ease);
	}
	[aria-checked='true'] .track {
		background: var(--oh-gold, var(--hx-color-primary));
		box-shadow: none;
	}
	[aria-checked='true'] .track::before {
		background: var(--oh-on-gold, var(--hx-color-primary-contrast));
		transform: translateX(19px);
	}
	@media (prefers-reduced-motion: reduce) {
		.track,
		.track::before {
			transition: none;
		}
	}
	@media (max-width: 640px) {
		.choices {
			display: flex;
			flex: 1 0 100%;
		}
		.choices button {
			flex: 1 0 auto;
		}
		.inp {
			flex: 1 0 100%;
		}
	}
</style>
