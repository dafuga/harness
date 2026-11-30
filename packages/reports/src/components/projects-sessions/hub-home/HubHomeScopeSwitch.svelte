<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import HarnessIcon from '$reports/components/explorer-ui/HarnessIcon.svelte';
	import { homeScopes } from '$reports/lib/projects-sessions/hub-home/homeScope';
	import type { HomeScope } from '$reports/lib/projects-sessions/hub-home/homeScope.types';
	import { columnKeyTarget } from './hubColumnKeys';

	let {
		scope,
		onScope
	}: {
		/** The stored choice. Every page header draws this control from the same one. */
		scope: HomeScope;
		onScope: (scope: HomeScope) => void;
	} = $props();
	const parts = {
		work: { label: 'Work', icon: 'briefcase' },
		personal: { label: 'Personal', icon: 'person' },
		both: { label: 'Both', icon: null }
	} as const;

	/** Arrow keys, Home and End move to a part and choose it, as in any set of exclusive choices. */
	function move(event: KeyboardEvent & { currentTarget: HTMLButtonElement }) {
		const next = columnKeyTarget(homeScopes, scope, event.key);
		if (!next) return;
		event.preventDefault();
		onScope(next);
		const group = event.currentTarget.parentElement;
		group?.querySelector<HTMLElement>(`[data-scope="${next}"]`)?.focus();
	}
</script>

<hx-div class="hs-switch" role="group" aria-label="Show work, personal or both">
	{#each homeScopes as part (part)}
		{@const { label, icon } = parts[part]}
		<hx-button
			type="button"
			class="hs-part"
			data-scope={part}
			aria-pressed={scope === part}
			onclick={() => onScope(part)}
			onkeydown={move}
		>
			{#if icon}<HarnessIcon name={icon} size={14} />{/if}{label}
		</hx-button>
	{/each}
</hx-div>

<style>
	.hs-switch {
		display: inline-flex;
		flex: none;
		gap: var(--hx-space-2);
		padding: var(--hx-space-3);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-large);
		background: var(--hx-color-surface);
	}
	.hs-part {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--hx-space-6);
		min-width: 0;
		min-height: var(--hx-space-36);
		padding: 0 var(--hx-space-14);
		border: 0;
		border-radius: calc(var(--hx-radius-large) - var(--hx-space-3));
		background: none;
		color: var(--hx-color-text-supporting);
		font: inherit;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
		white-space: nowrap;
		cursor: pointer;
	}
	.hs-part[aria-pressed='true'] {
		background: var(--hx-color-selected);
		box-shadow: inset 0 0 0 var(--hx-border-thin) var(--hx-color-border-strong);
		color: var(--hx-color-text);
	}
	/* A press answers at once, before the lists below have changed. */
	.hs-part:active {
		background: var(--hx-color-selected);
		color: var(--hx-color-text);
	}
	.hs-part:focus-visible {
		outline: var(--hx-border-thick) solid var(--hx-color-primary);
		outline-offset: var(--hx-space-2);
	}
	@media (hover: hover) {
		.hs-part:hover:not([aria-pressed='true']) {
			background: var(--hx-color-hover);
		}
	}
	/* On a phone the switch is a row of its own: three equal parts, each a full touch target. */
	@media (max-width: 700px) {
		.hs-switch {
			display: flex;
		}
		.hs-part {
			flex: 1;
			min-height: var(--hx-space-44);
			padding-inline: var(--hx-space-6);
		}
	}
</style>
