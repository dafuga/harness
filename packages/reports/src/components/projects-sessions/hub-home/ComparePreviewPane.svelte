<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import AppWindow from './AppWindow.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import PrototypeCanvas from './PrototypeCanvas.svelte';
	import type { Reference } from './comparePreview';
	import type { AppScreenSize, PreviewMotion } from './AppWindow.types';
	import type {
		PartTappedMessage,
		PreviewPlatformOption,
		PreviewPlatformPlacement
	} from './previewHeader.types';

	let {
		unavailable,
		reference,
		projectId,
		projectName,
		leftLabel,
		allowedHosts,
		device,
		labelsOn = false,
		platform = null,
		partPlacements,
		urlHost,
		endpoints,
		motion,
		onMotion,
		onRetry,
		onPartTap
	}: {
		unavailable: boolean;
		reference?: Reference;
		projectId: string;
		projectName?: string;
		leftLabel: string;
		allowedHosts?: readonly string[];
		device: AppScreenSize;
		labelsOn?: boolean;
		platform?: PreviewPlatformOption | null;
		partPlacements?: readonly PreviewPlatformPlacement[];
		urlHost?: string;
		endpoints?: readonly string[];
		motion?: PreviewMotion;
		onMotion?: (value: PreviewMotion) => void;
		onRetry: () => void;
		onPartTap?: (message: PartTappedMessage) => void;
	} = $props();
</script>

{#if unavailable}
	<EmptyMessage kind="error" text="This version is unavailable." retry={onRetry} />
{:else if !reference}
	<EmptyMessage kind="loading" text="Opening version…" />
{:else if 'review' in reference}
	<hx-div class="preview" data-size={device}>
		<PrototypeCanvas
			review={reference.review}
			title={leftLabel}
			{labelsOn}
			{platform}
			{partPlacements}
			{projectName}
			{urlHost}
			{endpoints}
			onPartTap={(msg) => onPartTap?.({ ...msg, side: 'left' })}
			{motion}
			{onMotion}
		/>
	</hx-div>
{:else}
	<AppWindow
		{projectId}
		{projectName}
		environment={reference.environment}
		{allowedHosts}
		openInSecureBrowser={reference.secure}
		screenSize={device}
		{labelsOn}
		{platform}
		{partPlacements}
		{urlHost}
		{endpoints}
		onPartTap={(msg) => onPartTap?.({ ...msg, side: 'left' })}
		{motion}
		{onMotion}
	/>
{/if}
