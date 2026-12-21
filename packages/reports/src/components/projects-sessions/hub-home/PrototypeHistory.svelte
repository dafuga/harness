<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { onMount } from 'svelte';
	import {
		buildPartHistory,
		textDiff,
		type PartHistoryEntry
	} from '$reports/lib/projects-sessions/hub-home/partHistory';
	import type {
		PrototypeRevisionReader,
		PrototypeRevisionRequest
	} from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	import PartHistory from './PartHistory.svelte';
	let {
		slug,
		nativeRequest,
		prototypes: factory
	}: {
		/** The imported prototype whose recorded revisions this history lists. */
		slug: string;
		nativeRequest?: PrototypeRevisionRequest;
		/** Reads recorded revisions; the page passes its prototypes factory. */
		prototypes: PrototypeRevisionReader;
	} = $props();
	let entries = $state<PartHistoryEntry[] | null>(null);
	let failed = $state(false);
	onMount(() => {
		factory.listImportRevisions(slug, nativeRequest).then(
			(history) => (entries = buildPartHistory(history)),
			() => (failed = true)
		);
	});
	async function htmlOf(revision: string): Promise<string | undefined> {
		const review = await factory.readImportRevision(slug, revision, nativeRequest);
		return review.html;
	}
	async function loadDiff(entry: PartHistoryEntry, previous: PartHistoryEntry) {
		const [before, after] = await Promise.all([htmlOf(previous.revision), htmlOf(entry.revision)]);
		return before === undefined || after === undefined ? undefined : textDiff(before, after);
	}
	const emptyText = $derived(
		failed
			? 'History could not be read.'
			: entries === null
				? 'Reading history…'
				: 'No recorded change for this part yet.'
	);
</script>

<PartHistory entries={entries ?? []} {loadDiff} {emptyText} />
