import type { OwnerHomeSnapshot } from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';

export const MORNING_ISO = '2026-12-21T09:30:00.000Z';
export const MORNING_MS = Date.parse(MORNING_ISO);

export const PROTOTYPE_ASKS = [
	['bf189', 'BuildFlexity', 'Offline download stuck at 0 of 189 on iPhone', 'Opus 5.5', true],
	['chess', 'Personal', 'Your turn: chess with your uncle', 'Gemini Neon', false],
	['design', 'Harness', 'Design ready: calendar for reminders and jobs', 'Opus 5.5', false],
	['wfmap', 'Harness', 'Agree the shared parts for every Hub page', 'Opus 5.5', false],
	['slack', 'BuildFlexity', 'Reply to Andriy on Slack', 'Ember', false],
	['draft', 'Harness', 'Show the draft message with a Copy button', 'Ember', false],
	['harborx', 'Harbor', 'Pick how the HRBR genesis supply is held', 'Astra', true],
	['per27', 'Boating', '2027 Valencia boating exam dates are out', 'Gemini Neon', false]
] as const;

export const PROTOTYPE_AGENTS = [
	[
		'cos',
		'Chief of Staff',
		'Opus 5.5',
		'idle',
		'daniel-primary-mbp',
		'Sorting 4 decisions for you'
	],
	[
		'des',
		'Hub Designer',
		'Opus 5.5',
		'working',
		'daniel-primary-mbp',
		'Prototype of every Hub page'
	],
	['arc', 'Architect', 'Astra', 'working', 'daniel-primary-mbp', 'Mapping pages to factories'],
	[
		'nud',
		'Nudge Maintainer',
		'Opus 5.5',
		'working',
		'harbor-mbp-2',
		'Fixing the remaining security findings'
	],
	[
		'bfq',
		'BuildFlexity QA',
		'Ember',
		'working',
		'harbor-mbp-2',
		'Reading the QA checklist results'
	],
	['har', 'Harbor Coordinator', 'Astra', 'idle', 'greymass-nuc', 'Waiting for your genesis choice'],
	[
		'boa',
		'Boating Assistant',
		'Gemini Neon',
		'idle',
		'daniel-primary-mbp',
		'Exam dates found, waiting for you'
	],
	[
		'rng',
		'RNG Monitor',
		'Gemini Neon',
		'offline',
		'greymass-nuc',
		'Offline. Starts again with the next alert'
	]
] as const;

export const PROTOTYPE_REMINDERS = [
	['r1', 'Follow up on the access application', 'Greymass', 'work', '2026-12-19T10:00:00Z', null],
	['r2', 'Check the Valencia exam dates', 'Boating', 'personal', '2026-12-19T11:00:00Z', null],
	['r3', 'Residency appointment check', 'Personal', 'personal', '2026-12-21T11:00:00Z', null],
	['r4', 'Check the Harbor staging certificate', 'Harbor', 'work', '2026-12-21T15:00:00Z', null],
	[
		'r5',
		'Call Andriy about the QA checklist',
		'BuildFlexity',
		'work',
		'2026-12-22T14:00:00Z',
		null
	],
	[
		'r6',
		'Approve the Friday Harness release',
		'Harness',
		'work',
		'2026-12-25T09:00:00Z',
		'Every week'
	],
	['r7', 'Book the boat for the weekend', 'Boating', 'personal', '2026-12-28T12:00:00Z', null],
	['r8', 'Renew the domain names', 'Personal', 'personal', '2027-01-05T09:00:00Z', 'Every year']
] as const;

export const RUNNING_ROWS = [
	['proto', 'Harness', 'Prototype of every Hub page', 'daniel-primary-mbp', 'Opus 5.5'],
	[
		'audit',
		'Harness',
		'Map every page to its factories and components',
		'daniel-primary-mbp',
		'Astra'
	],
	['nsec', 'Nudge', 'Fix the remaining security findings', 'harbor-mbp-2', 'Opus 5.5'],
	['bfqa', 'BuildFlexity', 'QA checklist: ask Andriy and read the results', 'harbor-mbp-2', 'Ember']
] as const;

export function prototypeQuota() {
	const subs = [
		['claude', 'Claude Code subscription', 62, 78],
		['codex', 'ChatGPT subscription', 18, 91],
		['gemini', 'Google Antigravity subscription', 88, 100],
		['meta', 'Muse Code High Usage subscription', 72, 84]
	] as const;
	return subs.map(([provider, plan, weekly, session]) => ({
		id: provider,
		provider,
		plan,
		account: null,
		readAt: MORNING_ISO,
		credits: null,
		history: [],
		agents: [],
		limits: [
			{ id: 'weekly', label: 'Weekly', left: weekly, resetsAt: '2026-12-24T09:00:00.000Z' },
			{ id: 'session', label: '5-hour', left: session, resetsAt: '2026-12-21T11:30:00.000Z' }
		]
	}));
}

export function buildLiveOverview() {
	const makeRow = (
		id: string,
		title: string,
		state: 'running' | 'open',
		model: string,
		computer: string | null
	) => ({
		key: id,
		itemId: id,
		title,
		state,
		status: state === 'running' ? ('in_progress' as const) : ('open' as const),
		outcome: null,
		stage: null,
		now: null,
		owner: null,
		computer,
		model,
		startedAt: MORNING_ISO,
		updatedAt: MORNING_ISO
	});
	const askModelRows = PROTOTYPE_ASKS.map(([id, , title, model]) => ({
		...makeRow(id, title, 'open', model, null),
		...(id === 'bf189' ? { now: 'From your comment on Staging' } : {}),
		...(id === 'wfmap'
			? {
					mapProgress: {
						total: 9,
						done: 4,
						working: 2,
						blocked: 1,
						checkedAt: MORNING_ISO,
						error: null,
						failedAt: null
					}
				}
			: {})
	}));
	const running = RUNNING_ROWS.map(([id, , title, mac, model]) =>
		makeRow(id, title, 'running', model, mac)
	);
	const todo = Array.from({ length: 11 }, (_, i) =>
		makeRow(`todo-${i + 1}`, `Queued task ${i + 1}`, 'open', 'Ember', null)
	);
	return {
		readAt: MORNING_ISO,
		projects: [
			{
				agent: 'Harness',
				running: running.length,
				counts: { open: 19, in_progress: 4, blocked: 0, done: 3 },
				rows: [...running, ...askModelRows, ...todo],
				updatedAt: MORNING_ISO
			}
		],
		machines: [],
		hiddenRuns: 0,
		omittedRows: 0
	};
}

export function planImages(snapshot: OwnerHomeSnapshot) {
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
