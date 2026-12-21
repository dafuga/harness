<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import LabelOverlayToggle from './LabelOverlayToggle.svelte';
	import PlatformPicker from './PlatformPicker.svelte';
	import type {
		PreviewPlatformOption,
		PreviewPlatformScreenSize
	} from './previewHeader.types';

	let {
		projectName,
		platforms = [],
		selectedPlatformId = null,
		screenSize = 'auto',
		platformMenuOpen = false,
		labelsOn = false,
		onTogglePlatformMenu,
		onSelectPlatform,
		onSelectScreenSize,
		onToggleLabels
	}: {
		projectName: string;
		platforms?: readonly PreviewPlatformOption[];
		selectedPlatformId?: string | null;
		screenSize?: PreviewPlatformScreenSize;
		platformMenuOpen?: boolean;
		labelsOn?: boolean;
		onTogglePlatformMenu?: (next: boolean) => void;
		onSelectPlatform?: (platformId: string | null) => void;
		onSelectScreenSize?: (size: PreviewPlatformScreenSize) => void;
		onToggleLabels?: (next: boolean) => void;
	} = $props();
</script>

{#if platforms.length > 0}
	<PlatformPicker
		{projectName}
		{platforms}
		{selectedPlatformId}
		{screenSize}
		open={platformMenuOpen}
		onToggleOpen={onTogglePlatformMenu}
		{onSelectPlatform}
		{onSelectScreenSize}
	/>
{/if}
<LabelOverlayToggle {labelsOn} onToggle={onToggleLabels} />
