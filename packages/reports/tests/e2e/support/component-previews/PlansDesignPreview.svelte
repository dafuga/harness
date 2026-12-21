<script lang="ts">
	import AppShell from '../../../../src/components/projects-sessions/hub-home/AppShell.svelte';
	import PlansPage from '../../../../src/components/projects-sessions/hub-home/PlansPage.svelte';
	import type {
		HomeAgent,
		HomePlan
	} from '../../../../src/lib/projects-sessions/hub-home/hubHome.types';
	import type { HomeLiveOverview } from '../../../../src/lib/projects-sessions/hub-home/homeLive.types';

	const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
	const mode = params.get('state') ?? 'default';
	const noop = () => {};

	const shots = (id: string, count: number) => ({
		promotions: [],
		artifacts: {
			design: {
				links: Array.from({ length: count }, (_, i) => ({
					kind: 'image' as const,
					label: `Screenshot ${i + 1}`,
					url: `https://example.org/${id}-${i}.png`
				}))
			}
		}
	});
	const agent = (id: string, itemId: string, model: string): HomeAgent => ({
		id,
		name: id,
		state: 'working',
		sessions: 1,
		tasks: [],
		subAgents: { sessions: 0, tasks: [] },
		itemId,
		task: '',
		machine: null,
		model,
		since: '2026-12-20T08:00:00Z',
		question: null,
		messages: []
	});
	const plan = (row: Partial<HomePlan> & Pick<HomePlan, 'id' | 'title'>): HomePlan => ({
		project: 'Harness',
		state: 'in-progress',
		updatedAt: '2026-12-20',
		total: 0,
		done: 0,
		steps: [],
		...row
	});

	// The prototype's eight plans, mapped to Hub states with the same words on screen.
	const plans: HomePlan[] = [
		plan({ id: 'p6', title: 'Agree the shared parts for every Hub page', state: 'in-review' }),
		plan({
			id: 'p1',
			title: 'Every Hub page from one set of parts',
			done: 3,
			total: 8,
			planning: shots('p1', 6),
			prototypeReady: true,
			commentCount: 2
		}),
		plan({
			id: 'p2',
			title: 'Reliable offline downloads and QA checklist',
			project: 'BuildFlexity',
			state: 'in-review',
			done: 3,
			total: 5,
			planning: shots('p2', 2)
		}),
		plan({
			id: 'p3',
			title: 'Genesis accounts and recovery wallet',
			project: 'Harbor',
			state: 'approved',
			done: 1,
			total: 5,
			planning: shots('p3', 3),
			prototypeReady: true
		}),
		plan({ id: 'p4', title: 'Close the security review', project: 'Nudge', done: 1, total: 4 }),
		plan({
			id: 'p5',
			title: 'Calendar for reminders and repeating jobs',
			state: 'in-review',
			done: 2,
			total: 5,
			planning: shots('p5', 3)
		}),
		plan({ id: 'p7', title: 'Approve work from the chat', done: 3, total: 5 }),
		plan({ id: 'p8', title: 'Open the real app and comment on it', done: 3, total: 6 })
	];
	const agents: HomeAgent[] = [
		agent('opus-p6', 'p6', 'Opus 5.5'),
		agent('opus-p1', 'p1', 'Opus 5.5'),
		agent('opus-p2', 'p2', 'Opus 5.5'),
		agent('astra-p3', 'p3', 'Astra'),
		agent('opus-p4', 'p4', 'Opus 5.5'),
		agent('opus-p5', 'p5', 'Opus 5.5'),
		agent('opus-p7', 'p7', 'Opus 5.5'),
		agent('opus-p8', 'p8', 'Opus 5.5')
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
						itemId: 'p6',
						title: 'Agree the shared parts for every Hub page',
						map: 'https://github.com/example/hub/issues/42',
						mapProgress: {
							total: 9,
							done: 4,
							working: 2,
							blocked: 1,
							checkedAt: '2026-12-20T10:00:00Z',
							error: null,
							failedAt: null
						}
					}
				]
			}
		]
	} as unknown as HomeLiveOverview;
	const shown = mode === 'empty' ? [] : mode === 'loading' || mode === 'error' ? null : plans;
</script>

<AppShell
	activePage="plans"
	scope="work"
	mockMode={true}
	alerts={{ overloaded: 8, needsYou: 3, remindersDue: 2, vaultPending: 5 }}
	onNavigate={noop}
	onScopeChange={noop}
>
	<PlansPage
		{overview}
		plans={shown}
		{agents}
		open={noop}
		{...mode === 'loading' ? { loading: true } : {}}
		{...mode === 'error' ? { retry: noop } : {}}
	/>
</AppShell>
