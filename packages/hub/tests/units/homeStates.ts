import type { OwnerHomeSnapshot } from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { homeClock } from '../e2e/hub-home-fixture-data';

/** A morning, so Home greets as the approved prototype does. */
export const homeMorning = homeClock + 12.5 * 3_600_000;

// Approved prototype rows: id, project, title, model. All names are sample data.
const needs = [
	['rv2417', 'Harness', 'Task card build missed the design target', 'Gemini Neon'],
	['rv2403', 'Harness', 'Home page build missed the design target', 'Astra'],
	['tk189', 'TrellisPilot', 'Offline download stuck at 0 of 189 on iPhone', 'Opus 5.5'],
	['chess', 'Personal', 'Your turn: chess with your coach', 'Gemini Neon'],
	['design', 'Harness', 'Design ready: calendar for reminders and jobs', 'Opus 5.5'],
	['wfmap', 'Harness', 'Agree the shared parts for every Hub page', 'Opus 5.5'],
	['slack', 'TrellisPilot', 'Reply to Robbie on Slack', 'Ember'],
	['draft', 'Harness', 'Show the draft message with a Copy button', 'Ember'],
	['marlinx', 'Marlin', 'Pick how the MRLN seasonal stock is held', 'Astra'],
	['per27', 'Quilting', '2027 Fairview quilting fair dates are out', 'Gemini Neon']
] as const;
/** The lines and button words the prototype's rows carry. */
const rowExtras: Record<string, object> = {
	rv2417: { actionLabel: 'Review', review: '88% design match · target 90% · 3 rounds' },
	rv2403: { actionLabel: 'Review', review: '87% design match · target 90% · 2 rounds' },
	tk189: { commentContext: 'From your comment on Staging' },
	chess: { actionLabel: 'Play' },
	design: { actionLabel: 'Review' },
	slack: { actionLabel: 'Read' },
	draft: { actionLabel: 'Read' },
	marlinx: { actionLabel: 'Choose' },
	per27: { actionLabel: 'Read' }
};
const running = [
	['proto', 'Harness', 'Prototype of every Hub page', 'Opus 5.5'],
	['audit', 'Harness', 'Map every page to its factories and components', 'Astra'],
	['psec', 'Pingo', 'Fix the remaining shipping findings', 'Opus 5.5'],
	['tkqa', 'TrellisPilot', 'QA checklist: ask Robbie and read the results', 'Ember']
] as const;
const queued = 8;
const reminders = [
	['Follow up on the venue hire request', 'Bluefern', -25],
	['Check the Fairview fair dates', 'Quilting', -1],
	['Allotment appointment check', 'Personal', 24],
	['Check the Marlin staging certificate', 'Marlin', 47],
	['Call Robbie about the QA checklist', 'TrellisPilot', 75],
	['Approve the Friday Harness release', 'Harness', 150],
	['Book the kiln for the weekend', 'Quilting', 216],
	['Renew the parking pass', 'Personal', 400]
] as const;
const sessions = [
	'Chief of Staff',
	'Hub Designer',
	'Architect',
	'Pingo Maintainer',
	'TrellisPilot QA',
	'Marlin Coordinator',
	'Quilting Assistant',
	'VEX Monitor'
];

export function homeSnapshotState(snapshot: OwnerHomeSnapshot, mode: string) {
	const updatedAt = new Date(homeMorning).toISOString();
	const work = mode !== 'empty';
	const row = (
		[id, project, title, model]: readonly [string, string, string, string],
		state: 'running' | 'blocked' | 'queued'
	) => ({
		project,
		row: {
			key: id,
			itemId: id,
			title,
			state,
			status: state === 'running' ? ('in_progress' as const) : ('blocked' as const),
			outcome: null,
			stage: null,
			now: null,
			owner: null,
			computer: state === 'running' ? 'office-primary-one' : null,
			model,
			startedAt: null,
			updatedAt,
			...(id === 'wfmap'
				? {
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
					}
				: {})
		}
	});
	const rows = work
		? [
				...needs.map((item) => row(item, 'blocked')),
				...running.map((item) => row(item, 'running')),
				...Array.from({ length: queued }, (_, i) =>
					row([`later${i}`, 'Harness', `Later task ${i + 1}`, 'Ember'], 'queued')
				)
			]
		: [];
	const projects = [...new Set(rows.map((item) => item.project))].map((agent) => {
		const own = rows.filter((item) => item.project === agent).map((item) => item.row);
		const count = (state: string) => own.filter((item) => item.state === state).length;
		return {
			agent,
			running: count('running'),
			counts: { open: count('queued'), in_progress: count('running'), blocked: count('blocked'), done: 0 },
			rows: own,
			updatedAt
		};
	});
	snapshot.liveOverview = { readAt: updatedAt, projects, machines: [], hiddenRuns: 0, omittedRows: 0 };
	snapshot.openAsks = work
		? needs.map(([itemId, project, title], i) => ({
				itemId,
				agentId: project,
				agentName: project,
				title,
				question: title,
				options:
					i === 2 ? [{ id: 'fix', label: 'Fix it now', effect: 'Starts the fix.' }] : [],
				since: new Date(homeMorning - (needs.length - i) * 60_000).toISOString(),
				...rowExtras[itemId]
			}))
		: [];
	snapshot.reminders = work
		? reminders.map(([title, project, hours], i) => ({
				itemId: `reminder${i}`,
				title,
				project,
				group: 'work' as const,
				at: new Date(homeMorning + hours * 3_600_000).toISOString(),
				updatedAt,
				repeats: null
			}))
		: [];
	const template = snapshot.agents[0];
	snapshot.agents = work
		? sessions.map((name, i) => ({
				...template,
				id: name,
				name,
				itemId: running[i]?.[0] ?? `session${i}`,
				task: running[i]?.[2] ?? name,
				model: running[i]?.[3] ?? 'Opus 5.5',
				question: null,
				messages: [],
				state: i < 4 ? ('working' as const) : ('needs-you' as const)
			}))
		: [];
	snapshot.plans = [];
}
