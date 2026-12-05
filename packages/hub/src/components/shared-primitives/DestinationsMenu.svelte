<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_wya2kphdhh -->
<script module lang="ts">
	export const example = {
		rows: [
			{ label: 'Projects', href: '#projects' },
			{ label: 'Devices', caption: '3 paired', href: '#devices' },
			{ label: 'Vault', caption: '2 requests waiting', href: '#vault' },
			{ label: 'Needs you inbox', href: '#needs-you' },
			{ label: 'Plans and schedule', href: '#plans' },
			{ label: 'Agent settings', href: '#agent-settings' },
			{ label: 'Design options', caption: '3 designs' },
			{ label: 'Download apps', href: '#download-apps' }
		]
	};
</script>

<script lang="ts">
	import DestinationRow from './DestinationRow.svelte';
	import LabelValuePair from './LabelValuePair.svelte';

	let {
		rows
	}: {
		rows: { label: string; caption?: string; href?: string }[];
	} = $props();
</script>

<hx-ul
	data-harness-component="destinations-menu"
	class="destinations-menu"
	aria-label="Destinations"
>
	{#each rows as row, index (index)}
		<hx-li
			class={[
				'destinations-menu-item',
				index === 0 && 'destinations-menu-item-first',
				!row.caption && 'destinations-menu-item-short'
			]
				.filter(Boolean)
				.join(' ')}
		>
			{#if row.href === undefined}
				<hx-div class="destinations-menu-plain">
					<LabelValuePair label={row.caption ?? ''} value={row.label} />
				</hx-div>
			{:else}
				<DestinationRow label={row.label} caption={row.caption} href={row.href} />
			{/if}
		</hx-li>
	{/each}
</hx-ul>

<style>
	.destinations-menu {
		box-sizing: border-box;
		width: 696px;
		max-width: 100%;
		margin: 0;
		padding: 0;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-large);
		background: var(--hx-color-surface);
		overflow: hidden;
		list-style: none;
	}

	.destinations-menu-item {
		display: block;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* The design's first row sits directly under the box border, with no line of its own. */
	.destinations-menu-item-first :global(.destination-row),
	.destinations-menu-item-first .destinations-menu-plain {
		border-top: 0;
	}

	/* Rows without a caption are 49px tall in the design; the shared row is 67px. */
	.destinations-menu-item-short :global(.destination-row) {
		height: 49px;
	}

	.destinations-menu-item-short :global(.lvp-label) {
		display: none;
	}

	.destinations-menu-plain {
		box-sizing: border-box;
		display: block;
		width: 100%;
		height: 67px;
		margin: 0;
		padding: 14px 20px;
		border: 0;
		border-top: 1px solid var(--hx-color-surface-card-line);
		border-radius: 0;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
	}

	/* Title above caption, with the design's tight spacing between the two lines. */
	.destinations-menu-item :global([data-harness-component='label-value-pair']) {
		display: flex;
		flex-direction: column-reverse;
	}

	.destinations-menu-item :global(.lvp-value) {
		margin-top: 0;
	}

	.destinations-menu-plain :global(.lvp-value) {
		margin-top: 0;
	}
</style>
