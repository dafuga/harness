<!-- @harness-tier organism -->
<!-- @harness-atoms ./atoms -->
<!-- @harness-uid u_5wsai7uxp4 -->
<script lang="ts">
	import { onMount } from 'svelte';
	import {
		applyAppTheme,
		readAppTheme,
		saveAppTheme
	} from '../../utils/shared-primitives/readAppTheme';
	/** The theme of this device. It applies at once, to every page of the app. */
	let light = $state(false);
	let saved = $state(true);
	onMount(() => {
		light = readAppTheme() === 'light';
	});
	function choose(checked: boolean) {
		light = checked;
		const theme = checked ? 'light' : 'dark';
		applyAppTheme(theme);
		saved = saveAppTheme(theme);
	}
</script>

<hx-section class="appearance-settings" data-harness-component="appearance-settings">
	<hx-h2>Appearance</hx-h2>
	<hx-label class="appearance-setting">
		<hx-span>Light mode</hx-span>
		<hx-input
			type="checkbox"
			role="switch"
			checked={light}
			onchange={(event) => choose(event.currentTarget.checked)}
		/>
	</hx-label>
	<hx-small>Harness uses dark mode unless you turn this on. Kept on this device.</hx-small>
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
	.appearance-setting {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-16);
		min-height: 44px;
		cursor: pointer;
		font-weight: var(--hx-style-weight-semibold);
	}
	input[role='switch'] {
		position: relative;
		flex: none;
		appearance: none;
		width: 48px;
		height: 28px;
		margin: 0;
		padding: 0;
		border: var(--hx-border-thin) solid var(--hx-color-text-muted);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface-raised);
		cursor: pointer;
		transition: background var(--hx-motion-fast) var(--hx-motion-ease);
	}
	input[role='switch']::after {
		content: '';
		position: absolute;
		top: 3px;
		left: 3px;
		width: 20px;
		height: 20px;
		border-radius: var(--hx-radius-round);
		background: var(--hx-color-text-muted);
		transition: translate var(--hx-motion-fast) var(--hx-motion-ease);
	}
	input[role='switch']:checked {
		border-color: var(--hx-color-primary);
		background: var(--hx-color-primary);
	}
	input[role='switch']:checked::after {
		background: var(--hx-color-primary-contrast);
		translate: 20px 0;
	}
	small {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
	}
	.appearance-error {
		margin: 0;
		color: var(--hx-color-error);
	}
	@media (prefers-reduced-motion: reduce) {
		input[role='switch'],
		input[role='switch']::after {
			transition: none;
		}
	}
</style>
