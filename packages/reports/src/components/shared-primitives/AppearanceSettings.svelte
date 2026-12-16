<!-- @harness-tier organism -->
<!-- @harness-atoms ./atoms -->
<!-- @harness-uid u_5wsai7uxp4 -->
<script lang="ts">
	import { onMount } from 'svelte';
	import {
		applyAppTheme,
		prefersLight,
		resolveThemePreference,
		readThemePreference,
		saveThemePreference
	} from '../../utils/shared-primitives/readAppTheme';
	import type { ThemePreference } from '../../utils/shared-primitives/readAppTheme.types';
	/** The theme of this device. It applies at once, to every page of the app. */
	let choice = $state<ThemePreference>('dark');
	let saved = $state(true);
	const options: { value: ThemePreference; label: string }[] = [
		{ value: 'dark', label: 'Dark' },
		{ value: 'light', label: 'Light' },
		{ value: 'system', label: 'System' }
	];
	onMount(() => {
		choice = readThemePreference();
		const query = globalThis.matchMedia?.('(prefers-color-scheme: light)');
		const follow = () => {
			if (choice === 'system') applyAppTheme(resolveThemePreference('system', prefersLight()));
		};
		query?.addEventListener?.('change', follow);
		return () => query?.removeEventListener?.('change', follow);
	});
	function choose(next: ThemePreference) {
		choice = next;
		applyAppTheme(resolveThemePreference(next, prefersLight()));
		saved = saveThemePreference(next);
	}
</script>

<hx-section class="appearance-settings" data-harness-component="appearance-settings">
	<hx-h2>Appearance</hx-h2>
	<hx-div class="appearance-choice" role="group" aria-label="Theme">
		{#each options as option (option.value)}
			<hx-button
				type="button"
				class="appearance-option"
				aria-pressed={choice === option.value}
				onclick={() => choose(option.value)}>{option.label}</hx-button
			>
		{/each}
	</hx-div>
	<hx-small>Dark is the default. System follows this device's light or dark setting.</hx-small>
	{#if !saved}<hx-p class="appearance-error" role="alert">
			Not saved; this choice resets when the page reloads.
		</hx-p>{/if}
</hx-section>

<style>
	/* The same card as the other settings: a title, a row with its control on the right, a note. */
	.appearance-settings {
		display: grid;
		gap: var(--hx-space-12);
		padding: var(--hx-space-18) var(--hx-space-20);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-large);
		background: var(--hx-color-surface);
	}
	h2 {
		margin: 0;
		padding-bottom: var(--hx-space-12);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
		font-size: var(--hx-type-size-base);
	}
	.appearance-choice {
		display: inline-flex;
		gap: var(--hx-space-2);
		width: fit-content;
		max-width: 100%;
		padding: var(--hx-space-3);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-large);
		background: var(--hx-color-surface-raised);
	}
	.appearance-option {
		min-height: 44px;
		padding: 0 var(--hx-space-16);
		border: 0;
		border-radius: var(--hx-radius-small);
		background: transparent;
		color: var(--hx-color-text-supporting);
		font: inherit;
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}
	.appearance-option[aria-pressed='true'] {
		background: var(--hx-color-selected);
		color: var(--hx-color-text);
		box-shadow: inset 0 0 0 var(--hx-border-thin) var(--hx-color-border-strong);
	}
	small {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
	}
	.appearance-error {
		margin: 0;
		color: var(--hx-color-error);
	}
</style>
