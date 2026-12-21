<!-- @harness-tier organism -->
<script lang="ts">
	import TestRunList from '$reports/components/projects-sessions/hub-home/TestRunList.svelte';
	import TestStatusBadge from '$reports/components/projects-sessions/hub-home/TestStatusBadge.svelte';
	import type {
		TestRunRow,
		TestStatusData
	} from '$reports/components/projects-sessions/hub-home/testRun.types';

	const state =
		typeof window === 'undefined'
			? 'default'
			: (new URLSearchParams(window.location.search).get('state') ?? 'default');

	const DEFAULT_STATUS: TestStatusData = {
		status: 'failing',
		visual: true,
		currentSha: '23e1b99a1234567890abcdef1234567890ab',
		currentMessage: 'Visible focus ring on every button',
		runId: 4653,
		runAt: 'today 07:31',
		runDuration: '2 min 13 s',
		passed: 2,
		total: 3,
		failingNames: ['TaskCard in dark and light'],
		matchPercent: 76,
		previousPassingSha: '825c339f9876543210abcdef1234567890ab'
	};

	const DEFAULT_RUNS: TestRunRow[] = [
		{
			sha: '23e1b99a1234567890abcdef1234567890ab',
			message: 'Visible focus ring on every button',
			time: 'today 07:31',
			status: 'failing',
			runId: 4653,
			passed: 2,
			total: 3,
			matchPercent: 76,
			isCurrent: true
		},
		{
			sha: '825c339f9876543210abcdef1234567890ab',
			message: 'Show the shared empty message',
			time: 'yesterday 18:20',
			status: 'tested',
			runId: 4169,
			passed: 3,
			total: 3,
			matchPercent: 93
		},
		{
			sha: '4441ebf1234567890abcdef1234567890ab',
			message: 'Readable grey text in light mode',
			time: 'Fri 18 Dec 17:02',
			status: 'tested',
			runId: 4752,
			passed: 3,
			total: 3,
			matchPercent: 92
		},
		{
			sha: '60973f61234567890abcdef1234567890ab',
			message: 'First version of Task card',
			time: 'Thu 17 Dec 11:41',
			status: 'tested',
			runId: 4297,
			passed: 3,
			total: 3,
			matchPercent: 93
		}
	];

	const noop = () => {};
	const isLoading = state === 'loading';
	const errorText = state === 'error' ? 'Tests unavailable right now.' : null;
	const statusData = state === 'default' ? DEFAULT_STATUS : null;
	const runsData = state === 'default' ? DEFAULT_RUNS : [];
</script>

<div class="tur-preview">
	<div class="tur-stack">
		<TestStatusBadge
			data={statusData}
			variant="card"
			loading={isLoading}
			error={errorText}
			onRetry={noop}
			onRunTests={noop}
			onOpenRuns={noop}
			onSeeChanges={noop}
		/>
		<TestRunList
			runs={runsData}
			visual={true}
			currentSha={statusData?.currentSha ?? null}
			currentStatus={statusData?.status ?? null}
			loading={isLoading}
			error={errorText}
			onRetry={noop}
			onRunTests={noop}
			onOpenRun={noop}
		/>
	</div>
</div>

<style>
	.tur-preview {
		max-width: 420px;
		margin: 0 auto;
	}
	.tur-stack {
		display: grid;
		gap: var(--hx-space-14, 14px);
	}
</style>
