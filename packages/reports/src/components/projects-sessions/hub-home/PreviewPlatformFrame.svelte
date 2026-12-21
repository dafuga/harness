<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import PreviewConsoleView from './PreviewConsoleView.svelte';
	import {
		buildPartTappedMessage,
		collectOverlayLabels,
		parsePartTappedMessage
	} from './previewOverlay';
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
		PreviewPlatformPlacement,
		PreviewPlatformScreenSize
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
		screenSize?: PreviewPlatformScreenSize;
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
		if (!el || !labelsOn) return;
		const onClick = (event: Event) => {
			if (!(event.target instanceof Element)) return;
			const marked = event.target.closest('[data-m], [data-part]');
			const raw =
				marked?.getAttribute('data-m')?.split(' ')[0] ?? marked?.getAttribute('data-part') ?? '';
			const parsed = parsePartTappedMessage(
				buildPartTappedMessage({
					part: raw,
					project: projectId,
					from,
					env: envId,
					screen: screenSize,
					platform: platform?.id
				})
			);
			event.preventDefault();
			event.stopPropagation();
			if (parsed && onPartTap) onPartTap(parsed);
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
	data-preview-from={from}
	data-labels-on={labelsOn ? 'true' : undefined}
	data-platform={platform?.id}
>
	{#if frameKind === 'phone'}
		<hx-div class="plf-c plf-top plf-ios" aria-hidden="true">
			<hx-strong>9:41</hx-strong>
			<hx-span class="plf-spacer"></hx-span>
			<hx-span class="plf-sig"></hx-span>
			<hx-span class="plf-wifi"></hx-span>
			<hx-span class="plf-bat"></hx-span>
		</hx-div>
	{:else if frameKind === 'macos'}
		<hx-div class="plf-c plf-top plf-macw" aria-hidden="true">
			<hx-span class="plf-dot"></hx-span>
			<hx-span class="plf-dot mid"></hx-span>
			<hx-span class="plf-dot hi"></hx-span>
			<hx-span class="plf-title">{projectName || projectId || 'App'}{pageName ? ` · ${pageName}` : ''}</hx-span>
		</hx-div>
	{:else if frameKind === 'web'}
		<hx-div class="plf-c plf-top plf-webw" aria-hidden="true">
			<hx-span class="plf-dot"></hx-span>
			<hx-span class="plf-dot mid"></hx-span>
			<hx-span class="plf-dot hi"></hx-span>
			<hx-span class="plf-url">{urlHost || 'app'}{urlSlug ? `/${urlSlug}` : ''}</hx-span>
		</hx-div>
	{:else if frameKind === 'console' && platform}
		<hx-div class="plf-c plf-top plf-con" aria-hidden="true">
			<hx-span class="plf-dot"></hx-span>
			<hx-span class="plf-dot mid"></hx-span>
			<hx-span class="plf-dot hi"></hx-span>
			<hx-span class="plf-title">{platformConsoleTitle(platform)}</hx-span>
		</hx-div>
	{/if}

	{#if consoleData && platform}
		<PreviewConsoleView {platform} {pageName} {consoleData} />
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
				>
					{formatPartLabelText(lbl.name, lbl.factory, lbl.count, lbl.unavailable)}
				</hx-span>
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
		<hx-div class="plf-c plf-bot plf-ios" aria-hidden="true">
			<hx-span class="plf-home"></hx-span>
		</hx-div>
	{/if}
</hx-div>
