<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { keepLastCompared, listedComparison, loadLastCompared } from '$reports/lib/projects-sessions/hub-home/CompareFactory.last';
	import { comparisonAccess, usePreview } from '$reports/lib/projects-sessions/hub-home/nativeProjectPreview';
	import { type Snippet, onMount, untrack } from 'svelte';
	import type { PrototypeRevisionRequest } from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	import type { CompareKey, CompareLastUsedStore, CompareLastUsedUpdateInput, CompareLastUsedUpdateResult } from '$reports/lib/projects-sessions/hub-home/CompareFactory.types';
	import { compareNote, watchComparisonRefresh, loadComparison, projectComparison, openReference, type Sources, type Reference } from './comparePreview';
	import type { AppScreenSize, PreviewMotion } from './AppWindow.types';
	import type { CompareScreenSize } from './CompareView.types';
	import type { VersionPickerTab } from './VersionPicker.types';
	import type { PartTappedMessage, PreviewPlatformOption, PreviewPlatformPlacement } from './previewHeader.types';
	import ComparePreviewPane from './ComparePreviewPane.svelte';
	import CompareView from './CompareView.svelte';
	import EmptyMessage from './EmptyMessage.svelte';

	let {
		projectId, projectName, rightKey, prototypeSlug, activeCommentId, nativeRequest: reader, allowedHosts,
		size = 'desktop', onComment, children, stored = $bindable({}), commentMode = false,
		labelsOn = false, platform = null, partPlacements, urlHost, endpoints, onPartTap, lastUsed
	}: {
		projectId: string; projectName?: string; rightKey: CompareKey; prototypeSlug?: string; activeCommentId?: string;
		nativeRequest?: PrototypeRevisionRequest; allowedHosts?: readonly string[]; size?: AppScreenSize;
		stored?: CompareLastUsedStore; commentMode?: boolean; labelsOn?: boolean;
		platform?: PreviewPlatformOption | null; partPlacements?: readonly PreviewPlatformPlacement[];
		urlHost?: string; endpoints?: readonly string[]; onPartTap?: (message: PartTappedMessage) => void;
		onComment: (context: string, version: CompareKey, page: string) => void;
		lastUsed: { read: (store: CompareLastUsedStore, projectId: string, subjectId: string) => CompareKey | null; record: (store: CompareLastUsedStore, input: CompareLastUsedUpdateInput) => CompareLastUsedUpdateResult };
		children: Snippet<[PreviewMotion | undefined, (value: PreviewMotion) => void]>;
	} = $props();

	let initial = $state.raw<Sources>();
	let latest = $state.raw<Sources>();
	const source = $derived(latest ?? initial);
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
	const bridges = usePreview();
	const { nativeRequest, fetcher } = $derived(comparisonAccess(bridges(), projectId, prototypeSlug, reader));
	let reference = $state.raw<Reference>();
	let failed = $state(false);
	let unavailable = $state(false);
	const projection = $derived(source && projectComparison(source, rightKey, left, { sync, page, override: leftIndex, activeCommentId }));
	const key = $derived(projection?.left.key);
	const canOpen = $derived(projection?.left.available);
	const device = $derived(sync || leftSize === 'auto' ? size : leftSize);

	async function load() {
		failed = false;
		const result = await loadComparison(projectId, prototypeSlug, nativeRequest, { fetcher });
		if (!result) { failed = true; return; }
		initial = result;
		const previous = lastUsed.read(stored, projectId, rightKey) ?? lastUsed.read(loadLastCompared(), projectId, rightKey);
		left = listedComparison(previous, result);
		tab = rightKey.startsWith('p:') ? 'proto' : 'env';
	}
	onMount(() => void load());
	$effect(() => {
		if (!initial || (nativeRequest && !fetcher)) return;
		return watchComparisonRefresh(untrack(() => latest) ?? initial, {
			fetcher, slug: prototypeSlug, refreshFirst: !!activeCommentId,
			onUpdate: ({ source: next }) => { latest = next; }
		});
	});
	$effect(() => {
		reference = undefined; unavailable = false;
		const snapshot = untrack(() => source);
		if (!key || !snapshot || !canOpen) return;
		let live = true;
		void openReference(snapshot, key, { allowedHosts, fetcher }, nativeRequest).then(
			(value) => { if (live) reference = value; },
			() => { if (live) unavailable = true; }
		);
		return () => { live = false; };
	});
	function choose(next: CompareKey) {
		if (!source) return;
		left = next; picker = menu = false; leftIndex = 0;
		const update = lastUsed.record({ ...stored, ...loadLastCompared() }, { authorized: true, projectId, subjectId: rightKey, leftKey: next, currentRevision: source.revision, expectedRevision: source.revision });
		if (!update.saved) return;
		stored = update.store;
		if (!update.replayed) keepLastCompared(stored);
	}
	function receive(side: 'left' | 'right', value: PreviewMotion) {
		if ('page' in value && (sync || side === 'right')) page = value.page;
		if (!sync) return;
		if (side === 'left') rightMotion = value; else leftMotion = value;
	}
	function comment(spot?: { side: string; x?: number; y?: number }) {
		if (!projection) return;
		onComment(compareNote(projection, page, spot), projection.left.key, page);
	}
</script>

{#if failed}<EmptyMessage kind="error" text="Versions could not be loaded." retry={load} />
{:else if !projection}<EmptyMessage kind="loading" text="Loading versions…" />
{:else}
	<CompareView
		{projection} {projectName} isApp={rightKey.startsWith('e:')} rightPageTitle={page} leftScreenSize={leftSize}
		pickerOpen={picker} pickerTab={tab} leftMenuOpen={menu}
		onTogglePicker={() => (picker = !picker)} onClosePicker={() => (picker = false)} onPickerTabChange={(next) => (tab = next)}
		onToggleLeftMenu={() => (menu = !menu)} onCloseLeftMenu={() => (menu = false)}
		onSyncChange={(next) => { sync = next; if (sync && page !== 'Preview') leftMotion = { page }; }}
		onPickLeftKey={choose}
		onPickLeftPage={(index) => { leftIndex = index; const next = projection?.availableLeftPages[index]; if (next) leftMotion = { page: next.id ?? next.name }; }}
		onPickLeftScreenSize={(next) => (leftSize = next)}
		onComment={() => comment()} onCompareBefore={choose}
		commentMode={commentMode && !labelsOn} {labelsOn} {platform} {onPartTap}
		onPartSelect={commentMode && !labelsOn ? comment : undefined}
	>
		{#snippet leftPreview()}
			<ComparePreviewPane {unavailable} {reference} {projectId} {projectName} leftLabel={projection.left.label} {allowedHosts} {device} {labelsOn} {platform} {partPlacements} {urlHost} {endpoints} motion={leftMotion} onMotion={(value) => receive('left', value)} onRetry={load} {onPartTap} />
		{/snippet}
		{#snippet rightPreview()}
			<hx-div class="preview" data-size={size}>{@render children(rightMotion, (value) => receive('right', value))}</hx-div>
		{/snippet}
	</CompareView>
{/if}

<style>
	.preview { width: 100%; height: 100%; margin: auto; }
	.preview[data-size='phone'] { max-width: 390px; }
	.preview[data-size='tablet'] { max-width: 820px; }
</style>
