<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { watchThumbnail } from '$reports/lib/projects-sessions/hub-home/nativeProjectCatalog';
	import PlatformBadges from './PlatformBadges.svelte';
	import SpotPicker from './SpotPicker.svelte';
	import type { Platform } from '$reports/lib/projects-sessions/hub-home/PlatformsFactory';
	import PageSpeed from './PageSpeed.svelte';
	import DetailPanel from './DetailPanel.svelte';
	import ImageCard from './ImageCard.svelte';
	import PartContract from './PartContract.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import type { ProjectPart } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import { publishedGroups } from '$reports/lib/projects-sessions/hub-home/pageContracts';
	import {
		currentPartEntry,
		formatPartRevision
	} from '$reports/lib/projects-sessions/hub-home/partHistory';
	import PartHistory from './PartHistory.svelte';
	let {
		part,
		projectId,
		startingComment,
		allowedHosts,
		platforms = [],
		onPlatform,
		showGroups = false,
		returnFocusTo,
		onClose,
		onBrowse,
		onOpenPart,
		onReview
	}: {
		part: ProjectPart;
		projectId?: string;
		startingComment?: boolean;
		allowedHosts?: readonly string[];
		platforms?: Platform[];
		onPlatform?: (id: string) => void;
		showGroups?: boolean;
		returnFocusTo?: HTMLElement;
		onClose: () => void;
		onBrowse?: (page: string, tab: ProjectPart['category'], query?: string) => void;
		onOpenPart?: (id: string) => void;
		onReview?: () => void;
	} = $props();
	let body = $state<HTMLElement>();
	let preview = $state<string>();
	$effect(() => watchThumbnail(part, (value) => (preview = value)));
	const image = $derived(part.image ?? preview);
	let dialog = $state<HTMLDialogElement>();
	const kindLabel = $derived(
		part.category === 'Factories' ? 'Factory' : part.category.slice(0, -1)
	);
	const groups = $derived(showGroups && part.category === 'Pages' ? publishedGroups(part.id) : []);
	const revision = $derived(formatPartRevision(part));
	const historyEntries = $derived.by(() => {
		const entry = currentPartEntry(part);
		return entry ? [entry] : [];
	});
	const queued = $derived(part.work?.queued ?? 0);
	const running = $derived(part.work?.running ?? 0);
	$effect(() => {
		if (dialog && !dialog.open) dialog.showModal();
	});
	function close() {
		dialog?.close();
		onClose();
	}
</script>

<hx-dialog class="contract-sheet" aria-label={part.title} bind:this={dialog} oncancel={close}>
	<DetailPanel title={part.title} subtitle={part.id} kind="part" {returnFocusTo} onClose={close}>
		<hx-div class="pd-body" bind:this={body}>
			<hx-div class="pd-status">
				<hx-span class="pd-pill">{kindLabel}</hx-span>
				<StatusLabel state={part.status} />
				{#if queued}<hx-span class="pd-pill pd-warn">{queued} queued</hx-span>{/if}
				{#if running}<hx-span class="pd-pill pd-info">{running} running now</hx-span>{/if}
			</hx-div>
			{#if revision}<hx-p class="pd-rev">{revision}</hx-p>{/if}
			<PlatformBadges
				{platforms}
				choose={(id) => {
					close();
					onPlatform?.(id);
				}}
			/>
			{#if part.summary}<hx-p>{part.summary}</hx-p>{/if}
			{#if part.category !== 'Factories' && image}
				<ImageCard src={image} alt={'Picture of ' + part.title} />
			{/if}
			{#if part.category === 'Pages'}<PageSpeed measurements={part.pageSpeed} />{/if}
			{#each groups as group}
				{@const tab = group.id === 'c' ? 'Components' : 'Factories'}
				{#if group.count}
					<hx-section class="pd-box" aria-label={group.title}>
						<hx-div class="pd-box-head">
							<hx-h3>{group.title}</hx-h3>
							<hx-span class="pd-mut">{group.count}</hx-span>
						</hx-div>
						<hx-p class="pd-mut">{group.hint}</hx-p>
						<hx-div class="pd-links">
							{#each group.parts.slice(0, 4) as item}
								<hx-button
									type="button"
									class="pd-chip"
									onclick={() => {
										close();
										onBrowse?.(part.id, tab, item.id);
									}}>{item.name}</hx-button
								>
							{/each}
							{#if group.count > 4}
								<hx-button
									type="button"
									class="pd-chip"
									onclick={() => {
										close();
										onBrowse?.(part.id, tab);
									}}>See all {group.count}</hx-button
								>
							{/if}
						</hx-div>
					</hx-section>
				{/if}
			{/each}
			{#if part.category !== 'Pages' || part.contract || part.usedBy !== undefined}
				<PartContract
					contract={part.contract}
					factory={part.category === 'Factories'}
					usedBy={part.usedBy}
					openPart={onOpenPart}
				/>
			{/if}
			<PartHistory entries={historyEntries} />
			<hx-section class="pd-box" aria-label="Queued work">
				<hx-h3
					>{queued || running
						? `${queued} queued, ${running} running for this part`
						: 'Queued work'}</hx-h3
				>
				{#if !queued && !running}<hx-p class="pd-mut">Nothing queued.</hx-p>{/if}
			</hx-section>
		</hx-div>
		{#snippet footer()}
			{#if projectId}{#key projectId}<SpotPicker
						{projectId}
						partId={part.id}
						{body}
						{allowedHosts}
						initial={startingComment}
					/>{/key}{/if}
			{#if onReview}
				<hx-button
					type="button"
					class="pd-primary"
					onclick={() => {
						close();
						onReview();
					}}>Open prototype</hx-button
				>
			{/if}
		{/snippet}
	</DetailPanel>
</hx-dialog>

<style>
	.pd-body {
		display: grid;
		gap: 14px;
	}
	.pd-status,
	.pd-links,
	.pd-box-head {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	.pd-box-head {
		justify-content: space-between;
	}
	.pd-box {
		display: grid;
		gap: 8px;
		padding: 14px;
		border: 1px solid var(--oh-line, var(--hx-color-border));
		border-radius: 14px;
		background: var(--oh-card, var(--hx-color-surface-raised));
	}
	.pd-box h3,
	.pd-body p {
		margin: 0;
	}
	.pd-mut {
		color: var(--oh-muted, var(--hx-color-text-muted));
		font-size: 13px;
	}
	.pd-rev {
		margin: 0;
		font-family: ui-monospace, Menlo, monospace;
		font-size: 12.5px;
		color: var(--oh-muted, var(--hx-color-text-muted));
		overflow-wrap: anywhere;
	}
	.pd-pill {
		font-size: 12px;
		font-weight: 600;
		padding: 2px 9px;
		border-radius: 99px;
		background: var(--oh-line, #31312e);
	}
	.pd-warn {
		color: #f3c33b;
		background: color-mix(in srgb, #f3c33b 14%, transparent);
	}
	.pd-info {
		color: var(--oh-info, #73b7ff);
		background: color-mix(in srgb, var(--oh-info, #73b7ff) 14%, transparent);
	}
	.pd-chip,
	.pd-primary {
		min-height: 44px;
		padding: 0 14px;
		font: inherit;
		font-size: 13.5px;
		font-weight: 600;
		border-radius: 99px;
		cursor: pointer;
	}
	.pd-chip {
		color: inherit;
		background: var(--oh-line, #31312e);
		border: 1px solid transparent;
	}
	.pd-primary {
		width: 100%;
		border: 0;
		background: #f3c33b;
		color: #1b1503;
	}
</style>
