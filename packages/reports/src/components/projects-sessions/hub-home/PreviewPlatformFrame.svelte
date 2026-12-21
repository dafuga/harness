<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { buildPartTappedMessage, collectOverlayLabels } from './previewOverlay';
	import {
		computePlatformConsoleData,
		formatPartLabelText,
		platformConsoleTitle,
		platformFrameKind,
		platformMissingNote,
		platformUrlSlug
	} from './previewPlatform';
	import type {
		MissingPlatformNote,
		OverlayLabelItem,
		PartTappedMessage,
		PreviewPlatformOption,
		PreviewPlatformPlacement
	} from './previewHeader.types';
	import './PreviewPlatformFrame.css';
	import './LabelOverlayToggle.css';

	let {
		className = '',
		from,
		projectId = '',
		projectName,
		envId,
		screenSize,
		pageName,
		pageFactory,
		urlHost,
		endpoints,
		labelsOn = false,
		platform = null,
		partPlacements,
		onPartTap,
		children
	}: {
		className?: string;
		from: 'app' | 'prototype';
		projectId?: string;
		projectName?: string;
		envId?: string;
		screenSize?: 'auto' | 'phone' | 'tablet' | 'desktop';
		pageName?: string;
		pageFactory?: string;
		urlHost?: string;
		endpoints?: readonly string[];
		labelsOn?: boolean;
		platform?: PreviewPlatformOption | null;
		partPlacements?: readonly PreviewPlatformPlacement[];
		onPartTap?: (message: PartTappedMessage) => void;
		children?: Snippet;
	} = $props();

	let rootEl = $state<HTMLElement>();
	let overlayLabels = $state.raw<OverlayLabelItem[]>([]);
	let missingNotes = $state.raw<MissingPlatformNote[]>([]);

	const frameKind = $derived(platformFrameKind(platform?.id));
	const urlSlug = $derived(platformUrlSlug(pageName || ''));
	const consoleData = $derived(
		platform && frameKind === 'console'
			? computePlatformConsoleData(platform, partPlacements ?? [], endpoints, pageName)
			: null
	);

	$effect(() => {
		if (!rootEl || (!labelsOn && !platform)) {
			overlayLabels = [];
			missingNotes = [];
			return;
		}
		for (const el of rootEl.querySelectorAll('[data-m], [data-part]')) {
			const id = el.getAttribute('data-m')?.split(' ')[0] ?? el.getAttribute('data-part') ?? '';
			const note =
				platform && frameKind !== 'console'
					? platformMissingNote(id, platform, partPlacements)
					: null;
			el.classList.toggle('plf-off', Boolean(note));
			if (note) el.setAttribute('data-pfn', note);
			else el.removeAttribute('data-pfn');
		}
		const measured = collectOverlayLabels(rootEl, {
			pageName: labelsOn ? pageName : undefined,
			pageFactory,
			platformId: platform?.id
		});
		overlayLabels = labelsOn ? measured.labels : [];
		missingNotes = platform && frameKind !== 'console' ? measured.notes : [];
	});

	$effect(() => {
		const el = rootEl;
		if (!el || !labelsOn || !onPartTap) return;
		const onClick = (event: Event) => {
			if (!(event.target instanceof Element)) return;
			const marked = event.target.closest('[data-m], [data-part]');
			const part =
				marked?.getAttribute('data-m')?.split(' ')[0] ?? marked?.getAttribute('data-part');
			if (!part) return;
			event.preventDefault();
			event.stopPropagation();
			onPartTap(
				buildPartTappedMessage({
					part,
					project: projectId,
					from,
					env: envId,
					screen: screenSize,
					platform: platform?.id
				})
			);
		};
		el.addEventListener('click', onClick);
		return () => el.removeEventListener('click', onClick);
	});
</script>

<hx-div
	bind:this={rootEl}
	class={className}
	class:plf-frame={frameKind !== 'none'}
	class:plf-ios={frameKind === 'phone'}
	data-labels-on={labelsOn ? 'true' : undefined}
	data-platform={platform?.id}
	style="position:relative"
>
	{#if frameKind === 'phone'}
		<hx-div class="plf-c plf-top plf-ios" aria-hidden="true"
			><hx-strong>9:41</hx-strong><hx-span class="plf-spacer"></hx-span><hx-span class="plf-sig"
			></hx-span><hx-span class="plf-wifi"></hx-span><hx-span class="plf-bat"></hx-span></hx-div
		>
	{:else if frameKind === 'macos'}
		<hx-div class="plf-c plf-top plf-macw" aria-hidden="true"
			><hx-span class="plf-dot"></hx-span><hx-span class="plf-dot mid"></hx-span><hx-span
				class="plf-dot hi"
			></hx-span><hx-span class="plf-title"
				>{projectName || projectId || 'App'}{pageName ? ` · ${pageName}` : ''}</hx-span
			></hx-div
		>
	{:else if frameKind === 'web'}
		<hx-div class="plf-c plf-top plf-webw" aria-hidden="true"
			><hx-span class="plf-dot"></hx-span><hx-span class="plf-dot mid"></hx-span><hx-span
				class="plf-dot hi"
			></hx-span><hx-span class="plf-url">{urlHost || 'app'}{urlSlug ? `/${urlSlug}` : ''}</hx-span
			></hx-div
		>
	{:else if frameKind === 'console' && platform}
		<hx-div class="plf-c plf-top plf-con" aria-hidden="true"
			><hx-span class="plf-dot"></hx-span><hx-span class="plf-dot mid"></hx-span><hx-span
				class="plf-dot hi"
			></hx-span><hx-span class="plf-title">{platformConsoleTitle(platform)}</hx-span></hx-div
		>
	{/if}

	{#if consoleData && platform}
		<hx-div class="plf-v" class:cli={platform.id === 'cli'}>
			<hx-p class="plf-h"
				>{consoleData.command ??
					`${pageName || 'This page'} has no screen on ${platform.name}`}</hx-p
			>
			<hx-p class="plf-mut">
				{consoleData.running.length
					? `${consoleData.running.length} ${consoleData.running.length === 1 ? 'part runs' : 'parts run'} here.`
					: `Nothing of this page runs on ${platform.name}.`}
			</hx-p>
			{#if consoleData.running.length}
				<hx-div class="plf-g"
					><hx-h4>Runs on {platform.name}</hx-h4>{#each consoleData.running as row (row.id)}<hx-div
							class="plf-r"
							data-m={row.id}
							><hx-div class="plf-rt"
								><hx-strong>{row.id}</hx-strong>{#if row.description}<hx-span class="plf-mut"
										>{row.description}</hx-span
									>{/if}</hx-div
							>{#if row.buildState}<hx-span
									class="plf-st"
									class:info={row.buildState === 'building'}
									class:ok={row.buildState === 'built'}
									>{row.buildState === 'none' ? 'not built' : row.buildState}</hx-span
								>{/if}</hx-div
						>{/each}</hx-div
				>
			{/if}
			{#if consoleData.endpoints.length}
				<hx-div class="plf-g"
					><hx-h4>{platform.id === 'cli' ? 'Calls' : 'Answers'}</hx-h4
					>{#each consoleData.endpoints as ep}<hx-code class="plf-e">{ep}</hx-code>{/each}</hx-div
				>
			{/if}
			{#if consoleData.notHere.length}
				<hx-div class="plf-g"
					><hx-h4>Not here</hx-h4>{#each consoleData.notHere.slice(0, 8) as row (row.id)}<hx-div
							class="plf-r plf-off"
							data-m={row.id}
							><hx-div class="plf-rt"
								><hx-strong>{row.id}</hx-strong>{#if row.description}<hx-span class="plf-mut"
										>{row.description}</hx-span
									>{/if}</hx-div
							></hx-div
						>{/each}</hx-div
				>
			{/if}
		</hx-div>
	{:else}
		{@render children?.()}
	{/if}

	{#if overlayLabels.length}
		<hx-div class="pvlb" aria-hidden="true">
			{#each overlayLabels as lbl (`${lbl.isPage ? 'pg' : 'pt'}:${lbl.id}`)}
				<hx-span
					class="plb"
					class:pg={lbl.isPage}
					class:plf-lo={lbl.unavailable}
					style={lbl.isPage ? 'left:auto;right:10px;top:6px' : `left:${lbl.x}px;top:${lbl.y}px`}
					>{formatPartLabelText(lbl.name, lbl.factory, lbl.count, lbl.unavailable)}</hx-span
				>
			{/each}
		</hx-div>
	{/if}
	{#if missingNotes.length}
		<hx-div class="pvpf" aria-hidden="true">
			{#each missingNotes as note (note.partId)}
				<hx-span class="plf-n" style={`left:${note.x}px;top:${note.y}px`}>{note.text}</hx-span>
			{/each}
		</hx-div>
	{/if}
	{#if frameKind === 'phone'}
		<hx-div class="plf-c plf-bot plf-ios" aria-hidden="true"
			><hx-span class="plf-home"></hx-span></hx-div
		>
	{/if}
</hx-div>
