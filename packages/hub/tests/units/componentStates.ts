import { projectSchedulesCalendar } from '../../src/lib/factories/SchedulesFactory.calendar';
import { projectSchedulesJobs } from '../../src/lib/factories/SchedulesFactory.jobs';

export function scheduleProps(name: string, state: string) {
	if (name !== 'SchedulesCalendar' && name !== 'SchedulesJobs') return;
	const at = '2026-12-21T12:00:00Z';
	const job = {
		id: 'morning',
		title: 'Morning brief',
		at,
		agent: 'Ember',
		machine: null,
		source: 'tracker' as const,
		paused: false,
		recurring: true,
		jobVersion: at,
		scheduleText: 'Every day at 12:00'
	};
	const runs = state === 'default' ? [job] : [];
	const input = {
		scope: 'both' as const,
		now: Date.parse(at),
		timeZone: 'Europe/Lisbon',
		loading: state === 'loading',
		live: state === 'unavailable' ? null : [],
		stored: [],
		runs: state === 'unavailable' ? null : runs
	};
	const noop = () => {};
	if (name === 'SchedulesJobs') return { view: projectSchedulesJobs(input), onChoose: noop };
	return {
		view: projectSchedulesCalendar(input),
		onDayPicked: noop,
		onMonthChanged: noop,
		open: noop,
		done: noop,
		actionable: () => true
	};
}

/** Supply the normal component's public inputs. Never draw a replacement for the subject. */
export function withState(name: string, props: object, state: string) {
	if (!['empty', 'loading', 'unavailable'].includes(state)) return props;
	const empty = state === 'empty';
	const loading = state === 'loading';
	const text = empty ? 'No tasks yet' : loading ? 'Loading…' : 'Could not load tasks';
	const error = state === 'unavailable' ? text : '';
	const base = {
		...props,
		empty,
		loading,
		busy: loading,
		error,
		disabled: loading,
		unavailable: Boolean(error)
	};
	const overrides: Record<string, object> = {
		HistoryList: { commits: [], emptyText: text },
		TaskBoard: { columns: [{ id: 'active', label: 'Active', tasks: [] }] },
		TaskCard: { summary: text, status: text },
		StatusLabel: { label: text },
		EmptyMessage: { text },
		ListRow: { quietLine: text },
		UndoMessage: { message: text },
		PageHeader: { summary: text },
		NumberTile: { number: 0, status: text },
		MessageBubble: { text },
		MessageBox: { placeholder: text },
		SearchWindow: { query: '', items: [], results: [] },
		StepList: { steps: [] },
		ChoiceList: { choices: [] },
		ScreenGallery: { pictures: [{ url: 'https://example.com/desktop.png', label: text }] },
		ImageCard: { unavailableMessage: text },
		CommentBadge: { count: 0 },
		LoadMeter: { cpu: null, memory: null, disk: null, offline: !!error },
		PartCard: {
			part: { id: 'demo', title: 'Tasks', category: 'Pages', status: text, summary: text }
		},
		SettingRow: { value: text },
		PartContract: {
			contract: { inputs: [], outputs: [], states: [], errors: error ? [error] : [] }
		},
		ScopeSwitch: { value: 'all' },
		VaultRequest: empty ? { request: null } : loading ? { busy: true } : { error, disabled: true },
		SecretForm: empty
			? { requirement: null }
			: loading
				? { busy: true, disabled: true }
				: { error, disabled: true },
		SecureBrowser: empty
			? { site: '' }
			: loading
				? { status: 'handoff', busy: true, disabled: true }
				: { status: 'computer-off', error, disabled: true }
	};
	return { ...base, ...overrides[name] };
}

// Approved Hub 1797841759-30dd. Replay the public snapshot shapes, leaving
// the real Plans projection, AppShell and page code in charge of rendering.
type Snapshot =
	import('../../../reports/src/lib/projects-sessions/hub-home/hubHome.types').OwnerHomeSnapshot;
const planRows = [
	['p6', 'Agree the shared parts for every Hub page', 'Harness', 'in-review', 4, 9, false, 0],
	['p1', 'Every Hub page from one set of parts', 'Harness', 'in-progress', 3, 8, true, 2],
	[
		'p2',
		'Reliable offline downloads and QA checklist',
		'BuildFlexity',
		'in-review',
		3,
		5,
		false,
		0
	],
	['p3', 'Genesis accounts and recovery wallet', 'Harbor', 'approved', 1, 5, true, 0],
	['p4', 'Close the security review', 'Nudge', 'in-progress', 1, 4, false, 0],
	['p5', 'Calendar for reminders and repeating jobs', 'Harness', 'in-review', 2, 5, true, 1],
	['p7', 'Approve work from the chat', 'Harness', 'in-progress', 3, 5, true, 0],
	['p8', 'Open the real app and comment on it', 'Harness', 'in-progress', 3, 6, true, 0]
] as const;

export function plansSnapshot(snapshot: Snapshot, mode: string) {
	const updatedAt = '2026-11-21T22:30:00.000Z';
	// The current Home API supports only these three of the four prototype providers.
	const subscriptions = [
		['claude', 'Claude Code subscription', 62, 78],
		['codex', 'ChatGPT subscription', 18, 91],
		['gemini', 'Google Antigravity subscription', 88, 100]
	] as const;
	snapshot.providers.quota = subscriptions.map(([provider, plan, weekly, session]) => ({
		id: provider,
		provider,
		plan,
		account: null,
		readAt: updatedAt,
		credits: null,
		history: [],
		agents: [],
		limits: [
			{ id: 'weekly', label: 'Weekly', left: weekly, resetsAt: '2026-11-22T22:30:00.000Z' },
			{ id: 'session', label: '5-hour', left: session, resetsAt: '2026-11-22T00:30:00.000Z' }
		]
	}));
	if (mode !== 'default') return;
	snapshot.plans = planRows.map(
		([id, title, project, state, done, total, prototypeReady, commentCount]) => ({
			id,
			title,
			project,
			state,
			done,
			total,
			prototypeReady,
			commentCount,
			updatedAt,
			steps: []
		})
	);
	const template = snapshot.agents.find((a) => a.state === 'working');
	if (!template) throw Error('Missing agent data for Plans');
	snapshot.agents = snapshot.plans.map(({ id, state, title }) => ({
		...template,
		name: id,
		question: null,
		messages: [],
		id,
		itemId: id,
		task: title,
		model: id === 'p3' ? 'Astra' : 'Opus 5.5',
		state: state === 'in-review' ? 'needs-you' : 'working'
	}));
}

export function planMap(snapshot: Snapshot) {
	const plan = snapshot.plans.find((p) => p.id === 'p6')!;
	const updatedAt = plan.updatedAt;
	const row = {
		key: plan.id,
		itemId: plan.id,
		title: plan.title,
		state: 'blocked' as const,
		status: 'blocked' as const,
		outcome: null,
		stage: null,
		now: null,
		owner: null,
		computer: null,
		model: null,
		startedAt: null,
		updatedAt,
		map: 'https://github.com/example/demo/issues/1',
		mapProgress: {
			total: 9,
			done: 4,
			working: 2,
			blocked: 1,
			checkedAt: updatedAt,
			error: null,
			failedAt: null
		}
	};
	const counts = { open: 0, in_progress: 0, blocked: 1, done: 0 };
	snapshot.liveOverview = {
		readAt: updatedAt,
		projects: [{ agent: 'Harness', running: 0, counts, rows: [row], updatedAt }],
		machines: [],
		hiddenRuns: 0,
		omittedRows: 0
	};
}

export function planImages(snapshot: Parameters<typeof plansSnapshot>[0]) {
	const pictures: Record<string, string[]> = {
		p1: ['Home', 'Task board', 'Schedules', 'Projects', 'Vault', 'Agents'],
		p2: ['Offline downloads', 'QA checklist'],
		p3: ['Genesis accounts', 'HarborID wallet', 'Wallet recovery'],
		p5: ['Reminders', 'Repeating jobs', 'Calendar']
	};
	for (const plan of snapshot.plans) {
		const labels = pictures[plan.id];
		if (!labels) continue;
		const links = labels.map((label, i) => ({
			kind: 'image',
			label,
			url: 'https://design.example.test/' + plan.id + '-' + i + '.png'
		}));
		Object.assign(plan, {
			stage: 'design',
			planning: { promotions: [], artifacts: { design: { summary: plan.title, links } } }
		});
	}
}
