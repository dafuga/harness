<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script module lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import type {
		Review,
		ReviewTarget
	} from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	export function createImageSelector() {
		const phone = new MediaQuery('(max-width: 719px)');
		const tablet = new MediaQuery('(min-width: 720px) and (max-width: 960px)');
		return (images: Review['images'], manual?: Review['images'][number]) => {
			if (images.length < 2) return images[0];
			const match =
				manual &&
				images.find(
					(i) =>
						i.viewport === manual.viewport &&
						i.state === manual.state &&
						i.option === manual.option &&
						i.sha256 === manual.sha256
				);
			if (match) return match;
			if (phone.current) return images.find((i) => i.viewport === 'phone') ?? images[0];
			if (tablet.current) return images.find((i) => i.viewport === 'tablet') ?? images[0];
			return images[0];
		};
	}
</script>

<script lang="ts">
	import PreviewPlatformFrame from './PreviewPlatformFrame.svelte';
	import { attachPartTappedListener } from './previewOverlay';
	import type {
		PartTappedMessage,
		PreviewPlatformOption,
		PreviewPlatformPlacement
	} from './previewHeader.types';
	import {
		connectFrame,
		previewDocument,
		type FrameMotion
	} from '$reports/lib/projects-sessions/hub-home/prototypeFrame';

	let {
		review,
		title,
		version,
		target,
		pick = () => {},
		sending = false,
		motion,
		onMotion,
		labelsOn = false,
		platform = null,
		partPlacements,
		pageName,
		pageFactory,
		projectName,
		urlHost,
		endpoints,
		onPartTap,
		chosen = $bindable()
	}: {
		review: Review;
		title: string;
		version?: string;
		target?: ReviewTarget;
		pick?: (target: ReviewTarget) => void;
		sending?: boolean;
		motion?: FrameMotion;
		onMotion?: (value: FrameMotion) => void;
		labelsOn?: boolean;
		platform?: PreviewPlatformOption | null;
		partPlacements?: readonly PreviewPlatformPlacement[];
		pageName?: string;
		pageFactory?: string;
		projectName?: string;
		urlHost?: string;
		endpoints?: readonly string[];
		onPartTap?: (message: PartTappedMessage) => void;
		chosen?: Review['images'][number];
	} = $props();

	let frameEl = $state<HTMLIFrameElement>();
	const srcdoc = $derived(review.html ? previewDocument(review.html, !!onMotion) : undefined);
	let connection = $state.raw<ReturnType<typeof connectFrame>>();
	function attach(frame: HTMLIFrameElement) {
		frameEl = frame;
		function loaded() {
			connection?.dispose();
			if (frame.contentWindow && onMotion)
				connection = connectFrame(frame.contentWindow, (v) => onMotion?.(v));
		}
		frame.addEventListener('load', loaded);
		return {
			destroy() {
				connection?.dispose();
				frame.removeEventListener('load', loaded);
				if (frameEl === frame) frameEl = undefined;
			}
		};
	}
	$effect(() => {
		if (motion) connection?.send(motion);
	});
	$effect(() => {
		if (onPartTap)
			return attachPartTappedListener(
				null,
				() => frameEl,
				(msg) => onPartTap?.(msg)
			);
	});
	const sharedVersion = $derived(!!version && review.images.every((i) => i.state === version));
	const selectImage = createImageSelector();
	const selected = $derived(selectImage(review.images, chosen));
	let image = $derived(selected);
	let region = $derived(
		target?.imageSha256 === image?.sha256 &&
			target?.state === image?.state &&
			target?.viewport === image?.viewport
			? target?.region
			: undefined
	);
	function mark(x: number, y: number) {
		if (!image || sending || !review.canTarget || labelsOn) return;
		pick({
			imageSha256: image.sha256,
			state: image.state,
			viewport: image.viewport,
			region: {
				x: Math.min(0.9, Math.max(0, x - 0.05)),
				y: Math.min(0.9, Math.max(0, y - 0.05)),
				width: 0.1,
				height: 0.1
			}
		});
	}
	function point(event: MouseEvent) {
		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		if (!event.detail) return mark((region?.x ?? 0.45) + 0.05, (region?.y ?? 0.45) + 0.05);
		mark((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height);
	}
	function move(event: KeyboardEvent) {
		const dx = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft');
		const dy = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp');
		if (!dx && !dy) return;
		event.preventDefault();
		mark((region?.x ?? 0.45) + 0.05 + dx * 0.05, (region?.y ?? 0.45) + 0.05 + dy * 0.05);
	}
	let src = $state('');
	let failed = $state(false);
	function release(url: string) {
		if (url.startsWith('blob:')) URL.revokeObjectURL(url);
	}
	$effect(() => {
		const current = selected;
		src = '';
		failed = false;
		if (!current) return;
		let active = true;
		let url = '';
		void review.image(current).then(
			(v) => {
				if (!active) return release(v);
				url = v;
				src = url;
			},
			() => {
				if (active) failed = true;
			}
		);
		return () => {
			active = false;
			release(url);
		};
	});
</script>

<hx-div
	data-part="PrototypeCanvas"
	data-harness-component="prototype-canvas"
	data-labels-on={labelsOn ? 'true' : undefined}
	data-platform={platform?.id}
>
	<PreviewPlatformFrame
		from="prototype"
		projectId={projectName ?? ''}
		{projectName}
		pageName={pageName || title}
		{pageFactory}
		{urlHost}
		{endpoints}
		{labelsOn}
		{platform}
		{partPlacements}
		{onPartTap}
	>
		{#if review.images.length > 1}
			<hx-div class="screens">
				{#each review.images as item}
					<hx-button type="button" aria-pressed={selected === item} onclick={() => (chosen = item)}
						>{sharedVersion ? item.viewport : item.state + ' · ' + item.viewport}</hx-button
					>
				{/each}
			</hx-div>
		{/if}
		{#if srcdoc}
			<hx-iframe use:attach {title} sandbox="allow-scripts" referrerpolicy="no-referrer" {srcdoc}
			></hx-iframe>
		{:else if !review.images.length}<hx-p>No design images published.</hx-p>
		{:else if failed}<hx-p role="alert">This image is unavailable.</hx-p>
		{:else if src && selected}
			{#snippet picture()}
				<hx-img
					{src}
					alt={title + ' · ' + selected.state}
					draggable="false"
					onerror={() => (failed = true)}
				/>
				{#if region}<hx-span
						class="region"
						style:left={region.x * 100 + '%'}
						style:top={region.y * 100 + '%'}
						style:width={region.width * 100 + '%'}
						style:height={region.height * 100 + '%'}
					></hx-span>{/if}
			{/snippet}
			{#if review.canTarget && !labelsOn}
				<hx-p>Select a spot to comment. Use arrow keys to adjust.</hx-p>
				<hx-button
					class="picture"
					type="button"
					disabled={sending}
					aria-label={'Select a spot on ' + selected.state + ' · ' + selected.viewport}
					onclick={point}
					onkeydown={move}>{@render picture()}</hx-button
				>
			{:else}
				<hx-div class="picture">{@render picture()}</hx-div>
			{/if}
		{:else}<hx-p role="status">Loading image…</hx-p>{/if}
	</PreviewPlatformFrame>
</hx-div>

<style>
	iframe {
		display: block;
		width: 100%;
		height: 100%;
		min-height: 60dvh;
		border: 0;
	}
	.screens {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
		padding: 6px;
	}
	button {
		min-height: 44px;
		max-width: 100%;
		box-sizing: border-box;
		white-space: normal;
		overflow-wrap: anywhere;
		background: var(--oh-line);
		border: 0;
		color: inherit;
		font: inherit;
		border-radius: 24px;
		padding: 0 14px;
		cursor: pointer;
	}
	button[aria-pressed='true'] {
		color: var(--oh-warn);
	}
	.picture {
		position: relative;
		display: block;
		width: fit-content;
		max-width: 100%;
		margin: auto;
		padding: 0;
		border-radius: 0;
		min-height: 0;
		background: transparent;
	}
	button.picture {
		cursor: crosshair;
	}
	.region {
		position: absolute;
		pointer-events: none;
		box-sizing: border-box;
		border: medium solid var(--oh-warn);
		outline: thin solid var(--oh-card);
	}
	img {
		display: block;
		max-width: 100%;
		margin: auto;
		height: auto;
	}
</style>
