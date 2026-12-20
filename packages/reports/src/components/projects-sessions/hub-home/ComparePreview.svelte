<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { type Snippet, onMount } from 'svelte';
	import { readCompareSources } from '$reports/lib/projects-sessions/hub-home/CompareFactory.adapter';
	import {
		readLastComparison,
		recordLastComparison
	} from '$reports/lib/projects-sessions/hub-home/CompareFactory';
	import type {
		CompareKey,
		CompareLastUsedStore
	} from '$reports/lib/projects-sessions/hub-home/CompareFactory.types';
	import { projectComparison, openReference, type Sources, type Reference } from './comparePreview';
	import type { AppScreenSize, PreviewMotion } from './AppWindow.types';
	import type { CompareScreenSize } from './CompareView.types';
	import type { VersionPickerTab } from './VersionPicker.types';
	import CompareView from './CompareView.svelte';
	import AppWindow from './AppWindow.svelte';
	import PrototypeCanvas from './PrototypeCanvas.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	let {
		projectId,
		projectName,
		rightKey,
		prototypeSlug,
		allowedHosts,
		size = 'desktop',
		onComment,
		children,
		stored = $bindable({}),
		commentMode = false
	}: {
		projectId: string;
		projectName?: string;
		rightKey: CompareKey;
		prototypeSlug?: string;
		allowedHosts?: readonly string[];
		size?: AppScreenSize;
		stored?: CompareLastUsedStore;
		commentMode?: boolean;
		onComment: (context: string) => void;
		children: Snippet<[PreviewMotion | undefined, (value: PreviewMotion) => void]>;
	} = $props();
	let source = $state.raw<Sources>();
	let left = $state<CompareKey | null>(null);
	let picker = $state(false);
	let menu = $state(false);
	let tab = $state<VersionPickerTab>('env');
	let sync = $state(true);
	let leftSize = $state<CompareScreenSize>('auto');
	let leftIndex = $state(0);
	let page = $state('Preview');
	let leftMotion = $state<PreviewMotion>();
	let rightMotion = $state<PreviewMotion>();
	let reference = $state.raw<Reference>();
	let failed = $state(false);
	let unavailable = $state(false);
	const projection = $derived(
		source && projectComparison(source, rightKey, left, { sync, page, override: leftIndex })
	);
	const key = $derived(projection?.left.key);
	const canOpen = $derived(projection?.left.available);
	const device = $derived(sync || leftSize === 'auto' ? size : leftSize);
	async function load() {
		failed = false;
		const result = await readCompareSources({
			projectId,
			prototypeProjectSlug: prototypeSlug ?? projectId
		});
		if (!result.ok) {
			failed = true;
			return;
		}
		source = result;
		left = readLastComparison(stored, projectId, rightKey);
		tab = rightKey.startsWith('p:') ? 'proto' : 'env';
	}
	onMount(() => {
		void load();
	});
	$effect(() => {
		reference = undefined;
		unavailable = false;
		if (!key || !source || !canOpen) return;
		let live = true;
		void openReference(source, key, allowedHosts).then(
			(value) => {
				if (live) reference = value;
			},
			() => {
				if (live) unavailable = true;
			}
		);
		return () => {
			live = false;
		};
	});
	function choose(next: CompareKey) {
		if (!source) return;
		left = next;
		picker = menu = false;
		leftIndex = 0;
		stored = recordLastComparison(stored, {
			authorized: true,
			projectId,
			subjectId: rightKey,
			leftKey: next,
			currentRevision: source.revision,
			expectedRevision: source.revision
		}).store;
	}
	function receive(side: 'left' | 'right', value: PreviewMotion) {
		if ('page' in value && (sync || side === 'right')) page = value.page;
		if (!sync) return;
		if (side === 'left') rightMotion = value;
		else leftMotion = value;
	}
	function comment(spot?: { side: string; x?: number; y?: number }) {
		if (!projection) return;
		const coordinates =
			spot?.x != null && spot.y != null
				? ' ' + Math.round(spot.x * 100) + '%, ' + Math.round(spot.y * 100) + '%'
				: '';
		onComment(
			[
				'Compare',
				projection.left.key,
				'vs',
				rightKey,
				page,
				spot ? spot.side + coordinates : 'whole page'
			].join(' · ')
		);
	}
</script>

{#if failed}<EmptyMessage kind="error" text="Versions could not be loaded." retry={load} />
{:else if !projection}<EmptyMessage kind="loading" text="Loading versions…" />
{:else}
	<CompareView
		{projection}
		{projectName}
		isApp={rightKey.startsWith('e:')}
		rightPageTitle={page}
		leftScreenSize={leftSize}
		pickerOpen={picker}
		pickerTab={tab}
		leftMenuOpen={menu}
		onTogglePicker={() => (picker = !picker)}
		onClosePicker={() => (picker = false)}
		onPickerTabChange={(next) => (tab = next)}
		onToggleLeftMenu={() => (menu = !menu)}
		onCloseLeftMenu={() => (menu = false)}
		onSyncChange={(next) => {
			sync = next;
			if (sync && page !== 'Preview') leftMotion = { page };
		}}
		onPickLeftKey={choose}
		onPickLeftPage={(index) => {
			leftIndex = index;
			const next = projection?.availableLeftPages[index];
			if (next) leftMotion = { page: next.id ?? next.name };
		}}
		onPickLeftScreenSize={(next) => (leftSize = next)}
		onComment={() => comment()}
		onCompareBefore={choose}
		{commentMode}
		onPartSelect={commentMode ? comment : undefined}
	>
		{#snippet leftPreview()}
			{#if unavailable}<EmptyMessage
					kind="error"
					text="This version is unavailable."
					retry={load}
				/>
			{:else if !reference}<EmptyMessage kind="loading" text="Opening version…" />
			{:else if 'review' in reference}
				<hx-div class="preview" data-size={device}
					><PrototypeCanvas
						review={reference.review}
						title={projection.left.label}
						motion={leftMotion}
						onMotion={(value) => receive('left', value)}
					/></hx-div
				>
			{:else}
				<AppWindow
					{projectId}
					environment={reference.environment}
					{allowedHosts}
					openInSecureBrowser={reference.secure}
					screenSize={device}
					motion={leftMotion}
					onMotion={(value) => receive('left', value)}
				/>
			{/if}
		{/snippet}
		{#snippet rightPreview()}<hx-div class="preview" data-size={size}
				>{@render children(rightMotion, (value) => receive('right', value))}</hx-div
			>{/snippet}
	</CompareView>
{/if}

<style>
	.preview {
		width: 100%;
		height: 100%;
		margin: auto;
	}
	.preview[data-size='phone'] {
		max-width: 390px;
	}
	.preview[data-size='tablet'] {
		max-width: 820px;
	}
</style>
