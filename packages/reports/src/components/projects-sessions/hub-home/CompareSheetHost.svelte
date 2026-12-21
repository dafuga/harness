<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import VersionPicker from './VersionPicker.svelte';
	import { COMPARE_SCREEN_SIZES } from './CompareView';
	import type { ComparePageRef, CompareScreenSize } from './CompareView.types';
	import type { CompareKey, ComparePickerOptions, VersionPickerTab } from './VersionPicker.types';

	let {
		projectName,
		leftLabel,
		selectedKey,
		picker,
		availableLeftPages,
		leftPageIndex,
		leftSize,
		pickerOpen,
		pickerTab,
		leftMenuOpen,
		sheetOpen,
		sideSheet,
		onPickerTabChange,
		onPickLeftKey,
		onClosePicker,
		onCloseLeftMenu,
		onPickLeftScreenSize,
		onPickLeftPage
	}: {
		projectName?: string;
		leftLabel: string;
		selectedKey: CompareKey;
		picker: ComparePickerOptions;
		availableLeftPages: readonly ComparePageRef[];
		leftPageIndex: number;
		leftSize: CompareScreenSize;
		pickerOpen?: boolean;
		pickerTab?: VersionPickerTab;
		leftMenuOpen?: boolean;
		sheetOpen?: boolean;
		sideSheet?: Snippet;
		onPickerTabChange?: (tab: VersionPickerTab) => void;
		onPickLeftKey?: (key: CompareKey) => void;
		onClosePicker?: () => void;
		onCloseLeftMenu?: () => void;
		onPickLeftScreenSize?: (size: CompareScreenSize) => void;
		onPickLeftPage?: (index: number) => void;
	} = $props();
</script>

{#if pickerOpen}
	<hx-div class="cv-sheet">
		<VersionPicker
			{projectName}
			options={picker}
			{selectedKey}
			activeTab={pickerTab}
			onTabChange={onPickerTabChange}
			onPick={onPickLeftKey}
			onClose={onClosePicker}
		/>
	</hx-div>
{:else if leftMenuOpen}
	<hx-div class="cv-sheet">
		<hx-section class="pvs" aria-label="Page and size of this side">
			<hx-div class="pt">
				<hx-strong>Only {leftLabel}</hx-strong>
				<hx-button
					type="button"
					class="vp-close"
					aria-label="Close"
					onclick={() => onCloseLeftMenu?.()}
				>
					<HarnessIcon name="close" size={18} />
				</hx-button>
			</hx-div>
			<hx-div class="cvsz" role="group" aria-label="Screen size">
				{#each COMPARE_SCREEN_SIZES as sz (sz.id)}
					<hx-button
						type="button"
						class="cv-chip"
						class:on={leftSize === sz.id}
						aria-pressed={leftSize === sz.id}
						onclick={() => onPickLeftScreenSize?.(sz.id)}
					>
						{sz.label}
					</hx-button>
				{/each}
			</hx-div>
			<hx-div class="pvl">
				{#each availableLeftPages as pg (pg.index)}
					<hx-button
						type="button"
						class="cv-btn"
						aria-pressed={leftPageIndex === pg.index}
						onclick={() => onPickLeftPage?.(pg.index)}
					>
						{pg.name}
					</hx-button>
				{/each}
			</hx-div>
		</hx-section>
	</hx-div>
{:else if sheetOpen && sideSheet}
	<hx-div class="cv-sheet">{@render sideSheet()}</hx-div>
{/if}
