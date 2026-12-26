<script lang="ts">
	import AppShell from '../../../../src/components/projects-sessions/hub-home/AppShell.svelte';
	import AgentsPage from '../../../../src/components/projects-sessions/hub-home/AgentsPage.svelte';
	import AgentCard from '../../../../src/components/projects-sessions/hub-home/AgentCard.svelte';
	import QuotaMeter from '../../../../src/components/projects-sessions/hub-home/QuotaMeter.svelte';
	import StatusLabel from '../../../../src/components/projects-sessions/hub-home/StatusLabel.svelte';
	import type { DirectoryAgent } from '../../../../src/components/projects-sessions/hub-home/hubPersonalAgentsProjection';
	import type { AgentSources } from '../../../../src/components/projects-sessions/hub-home/homePageData';
	import type { HomeLiveOverview } from '../../../../src/lib/projects-sessions/hub-home/homeLive.types';
	import type { QuotaReading } from '../../../../src/lib/projects-sessions/hub-home/QuotaFactory';

	const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
	const mode = params.get('state') ?? 'default';
	const part = params.get('part') ?? '';
	const noop = () => {};
	const now = Date.parse('2026-12-21T08:30:00Z');

	const limited = mode === 'limited';
	const populated = limited || mode === 'default';
	let selected = $state('');
	const offline: DirectoryAgent = {
		id: 'rng',
		name: 'RNG Monitor',
		activity: 'Offline. Starts again with the next alert',
		area: 'work',
		status: { tone: 'quiet', label: 'Idle' },
		followsLabel: ''
	};
	const agents: DirectoryAgent[] = [
		{
			id: 'cos',
			directory: [
				{
					agent: offline,
					source: { state: 'offline', machine: 'Station C', model: 'Gemini Neon', itemId: null }
				}
			],
			name: 'Chief of Staff',
			activity: 'Sorting 4 decisions for you',
			area: 'work',
			status: { tone: 'quiet', label: 'Idle' },
			followsLabel: ''
		},
		{
			id: 'des',
			name: 'Hub Designer',
			activity: 'Prototype of every Hub page',
			area: 'work',
			status: { tone: 'working', label: 'Working' },
			followsLabel: ''
		},
		{
			id: 'arc',
			name: 'Architect',
			activity: 'Mapping pages to factories',
			area: 'work',
			status: { tone: 'working', label: 'Working' },
			followsLabel: ''
		},
		{
			id: 'nud',
			name: 'Nudge Maintainer',
			activity: 'Fixing the remaining security findings',
			area: 'work',
			status: { tone: 'working', label: 'Working' },
			followsLabel: ''
		},
		{
			id: 'bfq',
			name: 'BuildFlexity QA',
			activity: 'Reading the QA checklist results',
			area: 'work',
			status: { tone: 'working', label: 'Working' },
			followsLabel: ''
		},
		{
			id: 'har',
			name: 'Harbor Coordinator',
			activity: 'Waiting for your choice',
			area: 'work',
			status: limited ? { tone: 'needs', label: 'Needs you' } : { tone: 'quiet', label: 'Idle' },
			followsLabel: ''
		},
		{
			id: 'boa',
			name: 'Boating Assistant',
			activity: 'Exam dates found, waiting for you',
			area: 'work',
			status: { tone: 'quiet', label: 'Idle' },
			followsLabel: ''
		}
	];

	const live: (NonNullable<AgentSources>[number] & { question?: string })[] = [
		{ id: 'cos', state: 'idle', machine: 'Station A', model: 'Opus 5.5' },
		{
			id: 'des',
			state: 'working',
			machine: 'Station A',
			model: 'Opus 5.5',
			itemId: 'wfmap',
			question: limited ? undefined : 'Which shared parts should come first?'
		},
		{ id: 'arc', state: 'working', machine: 'Station A', model: 'Astra' },
		{ id: 'nud', state: 'working', machine: 'Station B', model: 'Opus 5.5' },
		{ id: 'bfq', state: 'working', machine: 'Station B', model: 'Ember' },
		{ id: 'har', state: 'idle', machine: 'Station C', model: 'Astra' },
		{ id: 'boa', state: 'idle', machine: 'Station A', model: 'Gemini Neon' }
	];

	// Rows as a linked Mac reports them; the page reads each map with PlansFactory.
	const overview = {
		readAt: '',
		machines: [],
		hiddenRuns: 0,
		omittedRows: 0,
		projects: [
			{
				rows: [
					{
						itemId: 'wfmap',
						title: 'Agree the shared parts for every Hub page',
						map: 'https://github.com/dafuga/harness/issues/1',
						mapProgress: {
							total: 9,
							done: 4,
							working: 2,
							blocked: 1,
							checkedAt: '2026-12-21T08:00:00Z',
							error: null,
							failedAt: null
						}
					}
				]
			}
		]
	} as unknown as HomeLiveOverview;

	const reading = (
		provider: QuotaReading['provider'],
		weekly: number,
		session: number
	): QuotaReading => ({
		id: provider,
		provider,
		account: null,
		plan: null,
		credits: null,
		readAt: new Date(now).toISOString(),
		history: [],
		agents: [],
		limits: [
			{ id: 'weekly', label: 'Weekly', left: weekly, resetsAt: null },
			{ id: 'session', label: '5-hour', left: session, resetsAt: null }
		]
	});

	const quota: QuotaReading[] = [
		reading('claude', 62, 78),
		reading('codex', 18, 91),
		reading('gemini', 88, 100),
		reading('meta', 72, 84)
	];
</script>

{#if part === 'AgentCard'}
	<div style="padding:16px;max-width:340px">
		<AgentCard agent={agents[0]} source={live[0]} open={noop} chat={noop} />
	</div>
{:else if part === 'QuotaMeter'}
	<div style="padding:16px">
		<QuotaMeter
			quota={mode === 'empty' ? [] : mode === 'default' ? quota : null}
			{now}
			loading={mode === 'loading'}
			unavailable={mode === 'error'}
		/>
	</div>
{:else if part === 'StatusLabel'}
	<div style="padding:16px">
		<StatusLabel
			state={mode === 'empty'
				? 'neutral'
				: mode === 'loading'
					? 'running'
					: mode === 'error'
						? 'error'
						: 'needs-you'}
			label={mode === 'empty'
				? 'No status'
				: mode === 'loading'
					? 'Loading…'
					: mode === 'error'
						? 'Unavailable'
						: 'Opus 5.5 · needs you'}
		/>
	</div>
{:else}
	<AppShell
		activePage="agents"
		scope="work"
		mockMode={true}
		alerts={{
			openTasks: 8,
			needsYou: 0,
			remindersDue: 2,
			plansWaiting: 0,
			vaultWaiting: 5,
			quotaPercent: 60
		}}
		onNavigate={noop}
		onScopeChange={noop}
	>
		<AgentsPage
			{overview}
			agents={populated ? agents : []}
			live={mode === 'error' ? null : populated ? live : []}
			loading={mode === 'loading'}
			error={mode === 'error' ? 'Could not load agent sessions.' : ''}
			retry={mode === 'error' ? noop : undefined}
			open={noop}
			canChat={(id) => !limited && id === offline.id}
			chat={(id) => (selected = id)}
		/>
		{#if selected}<output aria-label="Chat target">{selected}</output>{/if}
	</AppShell>
{/if}
