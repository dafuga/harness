<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import DesignMatchView from './DesignMatchView.svelte';
	import type { DesignMatchViewData } from './designMatch.types';
	import TestBreakdownSheet from './TestBreakdownSheet.svelte';
	import TestRunList from './TestRunList.svelte';
	import TestStatusBadge from './TestStatusBadge.svelte';
	import type { TestBreakdownData } from './testBreakdown.types';
	import type { TestRunRow, TestStatusData } from './testRun.types';

	let {
		test = undefined,
		testRuns = undefined,
		testBreakdown = null,
		designMatch = null,
		currentSha = null,
		onRunTests,
		onOpenRun
	}: {
		/** Test status of the shown version; omitted hides the card, null reads as none. */
		test?: TestStatusData | null;
		/** Recorded runs; omitted hides the list. */
		testRuns?: readonly TestRunRow[];
		/** Every case and unit test; adds the Every test link to the card. */
		testBreakdown?: TestBreakdownData | null;
		/** Comparison with the prototype; omitted hides it. */
		designMatch?: DesignMatchViewData | null;
		/** Version on screen when the status names none. */
		currentSha?: string | null;
		onRunTests?: () => void;
		onOpenRun?: (sha: string) => void;
	} = $props();

	let open = $state(false);
	let dialog = $state<HTMLDialogElement>();

	$effect(() => {
		if (dialog && !dialog.open) dialog.showModal();
	});

	function close() {
		dialog?.close();
		open = false;
	}
</script>

{#if test !== undefined}
	<TestStatusBadge
		data={test ?? null}
		variant="card"
		{onRunTests}
		onOpenBreakdown={testBreakdown ? () => (open = true) : undefined}
	/>
{/if}
{#if designMatch}
	<DesignMatchView data={designMatch} />
{/if}
{#if testRuns !== undefined}
	<TestRunList
		runs={testRuns}
		visual={test?.visual ?? false}
		currentSha={test?.currentSha ?? currentSha}
		currentStatus={test?.status ?? null}
		{onRunTests}
		{onOpenRun}
	/>
{/if}
{#if open && testBreakdown}
	<hx-dialog class="contract-sheet" aria-label="Tests" bind:this={dialog} oncancel={close}>
		<TestBreakdownSheet data={testBreakdown} onBack={close} onClose={close} />
	</hx-dialog>
{/if}
