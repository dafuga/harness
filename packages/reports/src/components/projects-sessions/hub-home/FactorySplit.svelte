<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_ikss72cmix -->
<script lang="ts">
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import ListRow from './ListRow.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import { iconFor } from '$reports/lib/projects-sessions/hub-home/platformsView';
	import type { FactorySplitSide } from './factorySplit.types';
	import './FactorySplit.css';

	let {
		client,
		server,
		onOpen
	}: {
		/** Factories that run in the app. */
		client: FactorySplitSide;
		/** Factories that run on the server. */
		server: FactorySplitSide;
		/** Opens a factory; rows are plain text without it. */
		onOpen?: (factoryId: string) => void;
	} = $props();
	const sides = $derived([
		{ heading: 'Client side', side: client, none: 'No client side factory' },
		{ heading: 'Server side', side: server, none: 'No server side factory' }
	]);
	const MARKS = {
		pass: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm-3.5 8.7 2.4 2.4 4.6-5',
		fail: 'M6 6l12 12M18 6 6 18'
	};
</script>

{#snippet icon(d: string, className: string, label?: string)}
	<hx-svg
		class={className}
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.8"
		role={label ? 'img' : undefined}
		aria-label={label}
		aria-hidden={label ? undefined : 'true'}><hx-svg-path {d} /></hx-svg
	>
{/snippet}

<hx-section class="fsp" aria-label="Factories used" data-harness-component="factory-split">
	<hx-h3>Factories used</hx-h3>
	{#each sides as { heading, side, none } (heading)}
		<hx-h4>{heading}</hx-h4>
		<hx-div class="fsp-group">
			<hx-div class="fsp-platforms">
				<hx-strong>{side.title}</hx-strong>
				{#each side.platforms as platform (platform.id)}<Pill variant="compact"
						>{@render icon(iconFor(platform.id), 'fsp-icon')}{platform.name}</Pill
					>{/each}
			</hx-div>
			{#each side.factories as factory (factory.id)}
				<hx-div class="fsp-row">
					<ListRow
						title={factory.id}
						quietLine={factory.description}
						open={onOpen ? () => onOpen(factory.id) : undefined}
					/>
					{#if factory.state}<StatusLabel state={factory.state} label={factory.stateLabel} />{/if}
					{#if factory.tests}{@render icon(
							MARKS[factory.tests],
							'fsp-test fsp-' + factory.tests,
							factory.tests === 'pass' ? 'Tests pass' : 'Tests fail'
						)}{/if}
				</hx-div>
			{:else}
				<hx-p class="fsp-none">{none}</hx-p>
			{/each}
		</hx-div>
	{/each}
</hx-section>
