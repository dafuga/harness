<!-- @harness-tier molecule -->
<!-- @harness-atoms ../atoms -->
<!-- @harness-uid u_vy373725he -->
<script lang="ts">
	import type { ZoomPoint } from '../../../utils/shared-primitives/trackpadZoom.types';
	import type { DragStart } from './ImageZoom.types';
	import { tick } from 'svelte';
	import { t } from '../../../utils/reports-media/reportLocale';
	import { imageAnchor, keepPointerInPlace } from './trackpadZoom';
	import { trackpadZoom } from '../../../utils/shared-primitives/trackpadZoom';
	import './imageZoom.css';
	let { src, alt }: { src: string; alt: string } = $props();

	// Scales are multiples of the image's natural pixels; null means fitted to the viewer.
	const STEPS = [0.25, 0.33, 0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 3, 4];
	const MAX_SCALE = STEPS[STEPS.length - 1];
	const EPSILON = 0.01;
	let image = $state<HTMLImageElement>();
	let stage = $state<HTMLDivElement>();
	let scale = $state<number | null>(null);
	let naturalWidth = $state(0);
	let renderedWidth = $state(0);
	let loadedSrc = $state<string | null>(null);
	let failedSrc = $state<string | null>(null);
	let failed = $derived(failedSrc === src);
	let loading = $derived(loadedSrc !== src && !failed);
	let drag = $state<DragStart | null>(null);
	let fitScale = 1;
	let zoomed = $derived(scale !== null);
	let current = $derived(scale ?? (naturalWidth ? renderedWidth / naturalWidth : 1));
	let percent = $derived(loadedSrc === src && naturalWidth ? `${Math.round(current * 100)}%` : '–');
	function imageReady() {
		naturalWidth = image?.naturalWidth ?? 0;
		loadedSrc = src;
		failedSrc = null;
	}
	function viewCenter(element: HTMLElement): ZoomPoint {
		return {
			x: (element.scrollLeft + element.clientWidth / 2) / element.scrollWidth,
			y: (element.scrollTop + element.clientHeight / 2) / element.scrollHeight
		};
	}
	function centerOn(element: HTMLElement, point: ZoomPoint) {
		element.scrollLeft = point.x * element.scrollWidth - element.clientWidth / 2;
		element.scrollTop = point.y * element.scrollHeight - element.clientHeight / 2;
	}
	async function zoomTo(next: number | null, pointer?: ZoomPoint) {
		const viewport = stage;
		if (!viewport || !image?.naturalWidth) return;
		const anchor = pointer ? imageAnchor(image, pointer) : zoomed ? viewCenter(viewport) : null;
		if (!zoomed) fitScale = image.clientWidth / image.naturalWidth;
		naturalWidth = image.naturalWidth;
		scale = next;
		await tick();
		if (anchor && next !== null) {
			if (pointer) keepPointerInPlace(viewport, image, anchor, pointer);
			else centerOn(viewport, anchor);
		}
	}
	function zoomIn() {
		const next = STEPS.find((step) => step > current + EPSILON);
		if (next) void zoomTo(next);
	}
	function zoomOut() {
		const from = scale;
		if (from === null) return;
		const next = STEPS.filter((step) => step < from - EPSILON).pop();
		void zoomTo(next && next > fitScale + EPSILON ? next : null);
	}
	// Fit comes from layout because bind:clientWidth lags a frame behind quick pinch bursts.
	function pinchControls() {
		if (!image?.naturalWidth) return null;
		const fitted = scale === null ? image.clientWidth / image.naturalWidth : fitScale;
		return { current: scale ?? fitted, minimum: fitted, maximum: MAX_SCALE, apply: zoomTo };
	}
	function startDrag(event: PointerEvent) {
		if (!zoomed || !stage || event.target !== image) return;
		if (event.pointerType !== 'mouse' || event.button !== 0) return;
		drag = { x: event.clientX, y: event.clientY, left: stage.scrollLeft, top: stage.scrollTop };
		stage.setPointerCapture(event.pointerId);
		event.preventDefault();
	}
	function moveDrag(event: PointerEvent) {
		if (!drag || !stage) return;
		stage.scrollLeft = drag.left - (event.clientX - drag.x);
		stage.scrollTop = drag.top - (event.clientY - drag.y);
	}
	function endDrag() {
		drag = null;
	}
	function keepArrowsForPanning(event: KeyboardEvent) {
		const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
		if (horizontal && stage && stage.scrollWidth > stage.clientWidth) event.stopPropagation();
	}
</script>

<hx-div class="zoom" data-harness-component="image-zoom">
	<hx-div class="zoom-bar" role="group" aria-label={$t('zoomControls')}>
		<hx-button
			class="step"
			aria-label={$t('zoomOut')}
			title={$t('zoomOut')}
			aria-disabled={!zoomed}
			onclick={zoomOut}>−</hx-button
		>
		<hx-output class="scale" aria-hidden={loading || failed}>{percent}</hx-output>
		<hx-button
			class="step"
			aria-label={$t('zoomIn')}
			title={$t('zoomIn')}
			aria-disabled={current >= MAX_SCALE - EPSILON}
			onclick={zoomIn}>+</hx-button
		>
		<hx-button class:active={scale === 1} aria-pressed={scale === 1} onclick={() => zoomTo(1)}
			>{$t('actualSize')}</hx-button
		>
		<hx-button class:active={!zoomed} aria-pressed={!zoomed} onclick={() => zoomTo(null)}
			>{$t('fitImage')}</hx-button
		>
		{#if drag}<hx-span class="drag-hint" role="status">{$t('panning')}</hx-span>{/if}
	</hx-div>
	<!-- svelte-ignore a11y_no_static_element_interactions, a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions focusable so keyboards can pan -->
	<hx-div
		bind:this={stage}
		use:trackpadZoom={pinchControls}
		class="stage"
		class:zoomed
		class:dragging={drag !== null}
		role={zoomed ? 'region' : undefined}
		aria-label={zoomed ? $t('panImage') : undefined}
		tabindex={zoomed ? 0 : undefined}
		onkeydown={keepArrowsForPanning}
		onpointerdown={startDrag}
		onpointermove={moveDrag}
		onpointerup={endDrag}
		onpointercancel={endDrag}
	>
		{#if loading}<hx-p role="status">Loading image…</hx-p>{/if}
		{#if failed}<hx-p role="alert">Image could not be loaded.</hx-p>{/if}
		<hx-img
			referrerpolicy="no-referrer"
			bind:this={image}
			bind:clientWidth={renderedWidth}
			{src}
			{alt}
			class:failed
			draggable="false"
			style:width={scale === null ? null : `${naturalWidth * scale}px`}
			onload={imageReady}
			onerror={() => (failedSrc = src)}
		/>
	</hx-div>
</hx-div>
