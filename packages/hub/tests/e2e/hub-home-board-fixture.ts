import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import type { PersonalWorkspaceSnapshot } from '../../../reports/src/components/projects-sessions/hub-home/hubPersonalWorkspace.types';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import type { CanaryAsk } from '../../../../scripts/needs-you-canary/canary.types';
import type {
	TrackerItemRecord,
	TrackerRunRecord,
	TrackerSources
} from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker.types';

/** Made-up Tracker records for the Home board. Every project, task and link is invented. */
export const boardClock = Date.parse('2026-11-28T19:00:00.000Z');
export const pullLink = 'https://github.com/example-org/garden-app/pull/42';
const ago = (minutes: number) => new Date(boardClock - minutes * 60_000).toISOString();

function item(
	id: string,
	title: string,
	fields: Partial<TrackerItemRecord> = {}
): TrackerItemRecord {
	return { id, title, status: 'open', agent: 'garden-app', updated_at: ago(60), ...fields };
}

function run(id: number, itemId: string, fields: Partial<TrackerRunRecord> = {}): TrackerRunRecord {
	return {
		id,
		item_id: itemId,
		node: 'studio-mac',
		state: 'running',
		started_at: boardClock - 600_000,
		ended_at: null,
		model: 'claude-opus-5-5',
		effort: 'high',
		...fields
	};
}

const waiting = [
	'Sketch the planting guide',
	'Tidy the sample photo folder',
	'Draft the frost warning copy',
	'Add a sample compost page',
	'Rename the sample bed labels',
	'Check the sample print layout'
].map((title, index) => item(`todo-${index}`, title, { updated_at: ago(70 + index) }));
waiting[0].due = ago(30);

/** More questions than any other column shows at first. */
export function extraQuestions(count: number): TrackerItemRecord[] {
	return Array.from({ length: count }, (_, index) =>
		item(`question-${index}`, `Choose sample bed ${index + 1}`, {
			status: 'blocked',
			needs_daniel: true,
			question: `Which plant goes in sample bed ${index + 1}?`,
			options: [
				{ label: 'Herbs', effect: 'Plants herbs.', recommended: true },
				{ label: 'Flowers', effect: 'Plants flowers.' }
			],
			askedAt: ago(80 - index)
		})
	);
}

/** Seven to do, two running, one urgent question, one urgent wait and one finished task. */
export function boardSample(): TrackerSources {
	return {
		machines: [{ node: 'studio-mac', status: 'ok' }],
		runs: [
			run(11, 'calendar'),
			run(13, 'search', { model: 'gpt-6.2-sol', effort: null }),
			run(12, 'todo-1', { state: 'queued', started_at: null, queued_at: boardClock - 60_000 })
		],
		items: [
			...waiting,
			item('todo-recipe', 'List the sample soup recipes', { agent: 'recipe-site' }),
			item('calendar', 'Build the watering calendar', {
				status: 'in_progress',
				notes_log: [
					{ at: ago(40), text: `Opened ${pullLink} for the calendar.` },
					{ at: ago(20), text: 'Calendar grid is ready for review.' },
					{ at: ago(5), text: 'watchdog context: sample automated note.' }
				]
			}),
			item('search', 'Index the sample recipes', { status: 'in_progress', agent: 'recipe-site' }),
			item('catalogue', 'Pick the seed catalogue layout', {
				status: 'blocked',
				priority: 'urgent',
				needs_daniel: true,
				question: 'Which layout should the catalogue open with?',
				options: [
					{ label: 'Grid', effect: 'Shows every packet at once.', recommended: true },
					{ label: 'List', effect: 'One packet per row.' }
				],
				askedAt: ago(90)
			}),
			item('sandbox', 'Connect the sample payment sandbox', {
				status: 'blocked',
				priority: 'urgent',
				blocked_reason:
					'Draft is ready; waiting on the sample account from ab12cd. Resume after it exists.'
			}),
			item('shipped', 'Publish the sample seed list', {
				status: 'done',
				agent: 'recipe-site',
				notes_log: [
					{
						at: ago(90),
						text: 'Merged https://github.com/example-org/recipe-site/pull/7 after review.'
					},
					{
						at: ago(10),
						text: 'QA comment on example-org/recipe-site#2039\nFailed retest reported in QA.\nThe seed list is still blank.'
					}
				]
			})
		]
	};
}

// Tasks treats unowned work as ready for the user. Give the scroll cases a real To do column.
function fillTodo(sources: TrackerSources, count: number) {
	const owner = 'garden-agent';
	sources.items.find(({ id }) => id === 'todo-1')!.owner = owner;
	for (let index = 1; index < count; index++)
		sources.items.push(
			item(`extra-${index}`, `Check sample bed ${index}`, { owner, updated_at: ago(80 + index) })
		);
}

function applyCanary(sources: ReturnType<typeof boardSample>, recentCanary: CanaryAsk) {
	const item = sources.items.find(({ id }) => id === 'catalogue')!;
	Object.assign(item, {
		title: recentCanary.title,
		question: recentCanary.question,
		askedAt: new Date(boardClock).toISOString(),
		options: recentCanary.labels.map((label, index) => ({
			label,
			effect: 'Synthetic answer',
			...(index === recentCanary.expected % recentCanary.labels.length && { recommended: true })
		}))
	});
}

export const workScope: PersonalWorkspaceSnapshot = {
	mock: true,
	scope: 'work',
	agents: [],
	drafts: [],
	replyTasks: [],
	reminders: [],
	calendarItems: [],
	chess: null
};

export function boardAnswer({
	older,
	questions = 0,
	todoCount = 0,
	legacyAskTitle,
	recentCanary
}: {
	older?: boolean;
	questions?: number;
	todoCount?: number;
	legacyAskTitle?: string;
	recentCanary?: CanaryAsk;
}) {
	const sources = boardSample();
	if (legacyAskTitle) sources.items.find(({ id }) => id === 'catalogue')!.title = legacyAskTitle;
	sources.items.push(...extraQuestions(questions));
	if (recentCanary) applyCanary(sources, recentCanary);
	if (todoCount) fillTodo(sources, todoCount);
	const liveOverview = buildHomeLiveOverview(sources, boardClock);
	if (older) delete liveOverview.board;
	return { ...buildHomeSnapshot(sources, noProviders, boardClock), liveOverview };
}
