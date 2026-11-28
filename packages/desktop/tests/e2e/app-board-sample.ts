import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import { buildHomeSnapshot } from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import type {
	HomeAgent,
	OwnerHomeSnapshot
} from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import type {
	TrackerItemRecord,
	TrackerRunRecord,
	TrackerSources
} from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker.types';

/**
 * MOCK DATA. The made-up work of the approved board designs (specification/designs/hub-board),
 * as a Tracker would report it. No project, task, agent, number or time here is real.
 */
export const sampleClock = Date.parse('2026-11-28T18:00:00.000Z');
const ago = (minutes: number) => new Date(sampleClock - minutes * 60_000).toISOString();
const today = (time: string) => `2026-11-28T${time}:00.000Z`;
const [primary, second, box] = ['Primary Mac', 'MacBook 2', 'Box'];

function item(
	id: string,
	agent: string,
	title: string,
	fields: Partial<TrackerItemRecord> = {}
): TrackerItemRecord {
	return { id, agent, title, status: 'open', updated_at: ago(60), ...fields };
}

function run(id: number, itemId: string, node: string, model: string): TrackerRunRecord {
	const started = sampleClock - 1_800_000;
	return {
		id,
		item_id: itemId,
		node,
		model,
		state: 'running',
		started_at: started,
		ended_at: null
	};
}

const todo = [
	['Harness', 'Show the design canvas on iPhone'],
	['Harness', 'Search across task notes'],
	['Notes app', 'Offline drafts sync when the phone reconnects'],
	['Shop site', 'Gift card balance on the checkout page'],
	['Notes app', 'Share a note as a read-only link'],
	['Harness', 'Weekly quota report by project'],
	['Shop site', 'Saved addresses at checkout']
].map(([agent, title], index) =>
	item(`todo-${index}`, agent, title, { updated_at: ago(70 + index) })
);
todo[2].due = today('18:30');

const active = [
	['Harness', 'Board view as the Hub home page', '19:40', primary, 'claude-fable-5-2'],
	['Harness', 'Realtime inbox on iPhone', '20:15', second, 'gpt-6.2-sol'],
	['Notes app', 'Notification service: delivery retries', '18:50', primary, 'claude-opus-5-5'],
	['Shop site', 'Checkout tests in mock mode', '19:05', second, 'gpt-6.1-terra'],
	['Harness', 'Release check for the weekly release', '18:30', primary, 'claude-sonnet-5-5']
].map(([agent, title, due, node, model], index) => ({
	item: item(`active-${index}`, agent, title, { status: 'in_progress', due: today(due) }),
	run: run(100 + index, `active-${index}`, node, model)
}));

function asked(
	id: string,
	agent: string,
	title: string,
	question: string,
	waited: number,
	choices: [string, string][],
	confirm?: 'money'
) {
	return item(id, agent, title, {
		status: 'blocked',
		needs_daniel: true,
		question,
		askedAt: ago(waited),
		options: choices.map(([label, effect], index) => ({
			label,
			effect,
			...(index === 0 && { recommended: true as const })
		})),
		confirm,
		notes_log: [{ at: ago(waited), text: 'Three layouts are mocked up and ready to compare.' }]
	});
}

const asks = [
	asked('canvas', 'Harness', 'Design canvas viewer', 'Which layout should it open with?', 134, [
		['Grid of screens', 'Every screen at a glance; tap one to enlarge it.'],
		['One screen at a time', 'Larger pictures, with arrows between screens.'],
		['Follow the last choice', 'Opens the way it was left on this device.']
	]),
	asked(
		'spec',
		'Notes app',
		'Notification service build',
		'Approve the spec before building?',
		46,
		[
			['Approve the spec', 'The build starts now.'],
			['Ask for changes', 'The coder revises the spec first.']
		]
	),
	asked(
		'checkout',
		'Shop site',
		'Live checkout tests',
		'Spend up to $5 on live tests today?',
		12,
		[
			['Spend up to $5', 'Runs the live checkout tests once.'],
			['Stay in mock mode', 'No money is spent today.']
		],
		'money'
	)
];

const waiting = [
	item('app-store', 'Harness', 'iPhone app update 1.8', {
		status: 'blocked',
		blocked_reason: 'Waiting on App Store review',
		updated_at: '2026-11-26T10:00:00.000Z'
	}),
	item('import', 'Notes app', 'Import from the old notes export', {
		status: 'blocked',
		blocked_reason: 'Waiting on: Offline drafts sync',
		updated_at: today('14:20')
	})
];

const merged: [string, string, string, number][] = [
	['Harness', 'Header quota pills show Claude and Codex', today('16:05'), 452],
	['Shop site', 'Order confirmation email', today('14:32'), 88],
	['Harness', 'Share device rows between Hub and Mac', today('13:10'), 472],
	['Notes app', 'Dark mode for the editor', today('11:47'), 131],
	['Harness', 'Digest delivery proof', '2026-11-27T15:00:00.000Z', 447],
	['Shop site', 'Faster product search', '2026-11-27T12:00:00.000Z', 86]
];
const done = Array.from({ length: 14 }, (_, index) => {
	const [agent, title, at, pr] = merged[index] ?? [
		'Harness',
		`Sample cleanup ${index - 5}`,
		'2026-11-25T12:00:00.000Z',
		300 + index
	];
	const link = `https://github.com/example-org/sample-app/pull/${pr}`;
	return item(`done-${index}`, agent, title, {
		status: 'done',
		updated_at: at,
		notes_log: [{ at, text: `Merged ${link} after review.` }]
	});
});

export function sampleSources(): TrackerSources {
	const load = (loadOne: number) => ({ cores: 100, loadOne });
	return {
		machines: [
			{ node: primary, status: 'ok', resources: load(62) },
			{ node: second, status: 'overloaded', resources: load(91) },
			{ node: box, status: 'offline' }
		],
		runs: active.map((entry) => entry.run),
		items: [...todo, ...active.map((entry) => entry.item), ...asks, ...waiting, ...done]
	};
}

function subscription(provider: 'claude' | 'codex', label: string, left: number, resets: string) {
	return {
		id: provider,
		provider,
		plan: 'Sample plan',
		account: null,
		readAt: new Date(sampleClock).toISOString(),
		limits: [{ id: provider, label, left, resetsAt: resets }],
		credits: null,
		history: [],
		agents: []
	};
}

const schedule = [
	['Nightly browser tests', today('22:00')],
	['Dependency update check', '2026-11-29T09:00:00.000Z'],
	['Weekly quota report', '2026-11-30T08:30:00.000Z'],
	['Backup check', '2026-11-30T09:00:00.000Z'],
	['Store listing check', '2026-12-01T07:00:00.000Z']
];

/** MOCK DATA. The one session Daniel talks to; the others are counted under it. */
const chiefOfStaff: HomeAgent = {
	id: 'cos',
	name: 'Chief of Staff',
	state: 'working',
	sessions: 0,
	tasks: [],
	subAgents: { sessions: 0, tasks: [] },
	itemId: 'cos-watch',
	task: 'Watching the sample sessions',
	machine: primary,
	model: 'claude-opus-5-5',
	since: ago(30),
	question: null,
	messages: []
};

/** MOCK DATA. What a computer would answer when asked for its Home. */
export function sampleHome(): OwnerHomeSnapshot {
	const sources = sampleSources();
	const scheduled = sources.items.concat(
		schedule.map(([title, due], index) =>
			item(`scheduled-${index}`, 'Harness', title, { due, status: 'open' })
		)
	);
	const providers = {
		quota: [
			subscription('claude', '5 hour', 64, today('21:10')),
			subscription('codex', 'Weekly', 22, '2026-11-30T00:00:00.000Z')
		],
		routines: [],
		routinesReadAt: new Date(sampleClock).toISOString()
	};
	const home = buildHomeSnapshot({ ...sources, items: scheduled }, providers, sampleClock);
	return {
		...home,
		agents: [chiefOfStaff, ...home.agents],
		liveOverview: buildHomeLiveOverview(sources, sampleClock)
	};
}
