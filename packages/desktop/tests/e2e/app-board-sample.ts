import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import { buildHomeSnapshot } from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import type {
	HomeAgent,
	HomeOpenAsk,
	OwnerHomeSnapshot
} from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { ago, item, primary, sampleClock, sampleSources, today } from './app-board-sample-work';

export { sampleClock };

/** MOCK DATA. The Home reading a Mac would build from the made-up work. */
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
export function sampleHome(extraTasks = 0): OwnerHomeSnapshot {
	const sources = sampleSources();
	for (let index = 0; index < extraTasks; index++) {
		sources.items.push(
			item(`board-scale-${index}`, 'Harness', `Sample task ${index}`, { status: 'open' })
		);
	}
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

const takeoverTitle = 'Harness container browser: private takeover for card entry';
export const nov30SessionSubtitle = `${takeoverTitle} · daniel-primary-mbp`;

/** MOCK DATA. Adds the Nov 30 named session with a long subtitle for safe-area and truncation checks. */
export function sampleHomeWithLongSession(): OwnerHomeSnapshot {
	const home = sampleHome();
	const since = ago(12);
	const agent: HomeAgent = {
		id: 'harness-takeover',
		name: 'harness',
		state: 'needs-you',
		sessions: 1,
		tasks: [{ itemId: 'harness-takeover', title: takeoverTitle, machine: 'daniel-primary-mbp' }],
		subAgents: { sessions: 0, tasks: [] },
		itemId: 'harness-takeover',
		task: takeoverTitle,
		machine: 'daniel-primary-mbp',
		model: 'claude-sonnet-5-5',
		since,
		question: 'Ready for private card entry takeover?',
		messages: []
	};
	const ask: HomeOpenAsk = {
		itemId: 'harness-takeover',
		agentId: 'harness-takeover',
		agentName: 'harness',
		title: takeoverTitle,
		question: 'Ready for private card entry takeover?',
		options: [
			{ label: 'Start takeover', effect: 'Opens the private browser session.', recommended: true },
			{ label: 'Wait', effect: 'Keeps the session paused.' }
		],
		since
	};
	const chief = {
		...home.agents[0],
		task: 'Watching sessions across Harness container browser private takeover and desktop sync'
	};
	return {
		...home,
		agents: [chief, agent, ...home.agents.slice(1)],
		openAsks: [ask, ...(home.openAsks ?? [])]
	};
}
