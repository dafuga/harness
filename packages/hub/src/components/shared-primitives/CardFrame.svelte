<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ojypl7vd5g -->
<script module lang="ts">
	export const example = {
		appearance: 'card' as const
	};

	// Page-keyed example props for the named variants. Each one renders the frame its page uses.
	export const HubSettingsHomePage = {
		appearance: 'settings' as const
	};

	export const HubAboutPage = {
		appearance: 'about' as const
	};

	export const NewDeviceCodePage = {
		appearance: 'new-device-code' as const
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { CardFrameAppearance } from './CardFrame.types';
	import CardFrameSettingsStyles from './CardFrame.Settings.svelte';
	import CardFrameAboutStyles from './CardFrame.About.svelte';
	import CardFrameNewDeviceCodeStyles from './CardFrame.NewDeviceCode.svelte';

	let {
		appearance = 'card',
		children
	}: {
		appearance?: CardFrameAppearance;
		children?: Snippet;
	} = $props();
</script>

<hx-div class="card-frame {appearance}" data-harness-component="card-frame">
	<CardFrameSettingsStyles />
	<CardFrameAboutStyles />
	<CardFrameNewDeviceCodeStyles />
	{@render children?.()}
</hx-div>

<style>
	.card-frame {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: 10px;
		width: 100%;
		min-width: 0;
		margin: 0;
		padding: 14px 16px;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-border);
		border-radius: 10px;
		color: var(--hx-color-text);
	}

	.card-frame.phone {
		padding: 14px;
		border-radius: 12px;
	}

	.card-frame.row {
		padding: 16px 20px;
		border-radius: 12px;
	}
</style>
